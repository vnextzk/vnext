import {
  PLANS_CONFIG_KV_KEY,
  type PlanConfig,
  type PlanEntitlements,
  type PlansConfigCache,
  VnextError,
  effectivePlan,
  entitlementsFromPlanConfig,
} from "@vnext/shared";
import {
  customDomains,
  deploymentMetrics,
  deployments,
  plans,
  projects,
  subdomainBindings,
  systemSettings,
  users,
} from "@vnext/shared/db/schema";
import { and, desc, eq, inArray, isNull, ne, not, or } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { unzipSync } from "fflate";

const ASSET_PRUNE_DELAY_SECONDS = 24 * 60 * 60;
const ASSET_UPLOAD_MIN_CONCURRENCY = 4;
const ASSET_UPLOAD_DEFAULT_CONCURRENCY = 8;
const ASSET_UPLOAD_MAX_CONCURRENCY = 16;
const ASSET_UPLOAD_MAX_BATCH_BYTES = 8 * 1024 * 1024;
const SMALL_ASSET_BYTES = 256 * 1024;
const LARGE_ASSET_BYTES = 2 * 1024 * 1024;
const MAX_SCAN_BYTES_PER_FILE = 2 * 1024 * 1024;
const MAX_SCAN_BYTES_PER_DEPLOYMENT = 10 * 1024 * 1024;
const DEPLOY_LIMITS_SETTING_KEY = "deploy.limits";
const INITIAL_ROUTE_CHECK_DELAY_SECONDS = 5;
const ROUTE_PROBE_TIMEOUT_MS = 8000;

type Env = {
  DB: D1Database;
  TEMP_BUCKET: R2Bucket;
  ASSETS_BUCKET: R2Bucket;
  ROUTES: KVNamespace;
  CONFIG: KVNamespace;
  MAINTENANCE_QUEUE: Queue;
  ROUTE_MAINTENANCE_QUEUE?: Queue;
  ASSET_MAINTENANCE_QUEUE?: Queue;
  PROJECT_LOCK_DO: DurableObjectNamespace;
  APP_BASE_DOMAIN: string;
  BLOCKED_CONTENT_TERMS?: string;
};

type Message = {
  deployment_id: string;
  project_id: string;
  user_id: string;
};

export type Asset = {
  path: string;
  body: Uint8Array;
  contentType: string;
};

type UserPlanRouteMetadata = {
  entitlements: PlanEntitlements;
  planExpiresAt: Date | null;
};

type DeployLimits = {
  unpackedMaxBytes: number;
  maxFileCount: number;
  maxSingleFileBytes: number;
};

type ZipManifest = {
  fileCount: number;
  totalUnpackedBytes: number;
  maxFileBytes: number;
  hasIndexHtml: boolean;
};

type DeploymentTiming = {
  startedAt: number;
  downloadMs: number;
  validateMs: number;
  uploadMs: number;
  routeSyncMs: number;
  routeCheckMs: number;
};

type DeploymentMetricSummary = {
  status: string;
  errorCode?: string | null;
  sourceBytes?: number | null;
  fileCount?: number | null;
  unpackedBytes?: number | null;
};

export default {
  async queue(batch: MessageBatch<Message>, env: Env): Promise<void> {
    for (const message of batch.messages) {
      try {
        await processDeployment(message.body, env);
        message.ack();
      } catch (error) {
        console.error("deploy-consumer queue error:", error);
        message.retry();
      }
    }
  },
};

export async function processDeployment(input: Message, env: Env) {
  const db = drizzle(env.DB);
  const [deployment] = await db
    .select()
    .from(deployments)
    .where(
      and(
        eq(deployments.id, input.deployment_id),
        or(eq(deployments.status, "pending"), eq(deployments.status, "deploying")),
      ),
    )
    .limit(1);
  if (!deployment?.sourceZipKey) {
    return;
  }

  let cleanupZip = true;
  const timing: DeploymentTiming = {
    startedAt: Date.now(),
    downloadMs: 0,
    validateMs: 0,
    uploadMs: 0,
    routeSyncMs: 0,
    routeCheckMs: 0,
  };
  let metricSummary: DeploymentMetricSummary = {
    status: deployment.status,
    sourceBytes: deployment.sourceZipSize,
    fileCount: deployment.fileCount,
    unpackedBytes: deployment.unpackedSize,
  };
  await db
    .update(deployments)
    .set({ status: "validating", errorMessage: null, startedAt: new Date(), updatedAt: new Date() })
    .where(eq(deployments.id, deployment.id));
  try {
    const downloadStart = Date.now();
    const object = await env.TEMP_BUCKET.get(deployment.sourceZipKey);
    if (!object) {
      throw new VnextError("UPLOAD_NOT_FOUND", "Uploaded ZIP file was not found.");
    }
    const source = new Uint8Array(await object.arrayBuffer());
    const digest = await sha256Hex(source);
    if (deployment.sourceZipSha256 && digest !== deployment.sourceZipSha256.toLowerCase()) {
      throw new VnextError("ARTIFACT_HASH_MISMATCH", "Deployment artifact hash mismatch.");
    }
    timing.downloadMs = elapsedMs(downloadStart);
    const userPlan = await resolveUserPlanRouteMetadata(env, input.user_id);
    const deployLimits = await resolveDeployLimits(env);
    const validateStart = Date.now();
    const assets = validateArtifact(source, deployment.sourceZipKey, deployLimits);
    scanBlockedContent(assets, env);
    const unpackedBytes = assets.reduce((sum, asset) => sum + asset.body.byteLength, 0);
    timing.validateMs = elapsedMs(validateStart);
    await db
      .update(deployments)
      .set({ status: "deploying", updatedAt: new Date() })
      .where(eq(deployments.id, deployment.id));

    const r2Prefix = `projects/${input.project_id}/deployments/${input.deployment_id}`;
    const uploadStart = Date.now();
    await putAssets(env, r2Prefix, assets);
    timing.uploadMs = elapsedMs(uploadStart);

    const [project] = await db
      .select()
      .from(projects)
      .where(eq(projects.id, input.project_id))
      .limit(1);
    if (!project) {
      throw new VnextError("PROJECT_NOT_FOUND", "Project not found.");
    }
    const route: Record<string, unknown> = {
      project_id: input.project_id,
      deployment_id: input.deployment_id,
      r2_prefix: r2Prefix,
      plan: userPlan.entitlements.code,
      show_attribution_badge: userPlan.entitlements.showAttributionBadge,
      plan_expires_at: userPlan.planExpiresAt?.toISOString() ?? null,
      updated_at: new Date().toISOString(),
    };
    if (project.passwordEnabled && project.accessPassword) {
      route.password_enabled = true;
      route.password = project.accessPassword;
    }
    const routeSyncStart = Date.now();
    await syncProjectRoutes(
      env,
      input.project_id,
      project.randomSubdomain,
      project.customSubdomain,
      route,
    );
    timing.routeSyncMs = elapsedMs(routeSyncStart);

    const url = `https://${project.customSubdomain ?? project.randomSubdomain}.${env.APP_BASE_DOMAIN}`;
    const routeCheckStart = Date.now();
    const routeOk = await probeUrl(url);
    timing.routeCheckMs = elapsedMs(routeCheckStart);
    if (!routeOk) {
      await db
        .update(projects)
        .set({ routeStatus: "sync_failed", updatedAt: new Date() })
        .where(eq(projects.id, project.id));
      await db
        .update(deployments)
        .set({
          status: "deploying",
          r2Bucket: "vnext-assets",
          r2Prefix,
          url,
          updatedAt: new Date(),
        })
        .where(eq(deployments.id, input.deployment_id));
      await routeMaintenanceQueue(env).send(
        {
          type: "route_check",
          project_id: input.project_id,
          deployment_id: input.deployment_id,
          attempt: 1,
        },
        {
          delaySeconds: INITIAL_ROUTE_CHECK_DELAY_SECONDS,
        },
      );
      metricSummary = {
        status: "deploying",
        sourceBytes: source.byteLength,
        fileCount: assets.length,
        unpackedBytes,
      };
      cleanupZip = false;
      return;
    }

    const now = new Date();
    await db
      .update(projects)
      .set({
        status: "active",
        routeStatus: "synced",
        isOnline: true,
        offlineAt: null,
        previousDeploymentId: project.currentDeploymentId,
        currentDeploymentId: input.deployment_id,
        updatedAt: now,
      })
      .where(eq(projects.id, project.id));
    await db
      .update(deployments)
      .set({
        status: "success",
        r2Bucket: "vnext-assets",
        r2Prefix,
        url,
        fileCount: assets.length,
        unpackedSize: unpackedBytes,
        finishedAt: now,
        updatedAt: now,
      })
      .where(eq(deployments.id, input.deployment_id));
    metricSummary = {
      status: "success",
      sourceBytes: source.byteLength,
      fileCount: assets.length,
      unpackedBytes,
    };
    await pruneDeploymentHistory(env, input.project_id, userPlan.entitlements.deploymentKeepCount);
  } catch (error) {
    await markFailed(env, input, error);
    metricSummary = {
      ...metricSummary,
      status: "failed",
      errorCode: error instanceof VnextError ? error.code : "INTERNAL_ERROR",
    };
  } finally {
    await writeDeploymentMetric(env, input, deployment.createdAt, timing, metricSummary);
    await unlock(env, input.project_id, input.deployment_id);
    if (cleanupZip) {
      await cleanupSourceZip(env, deployment.sourceZipKey);
    }
  }
}

async function putAssets(env: Env, r2Prefix: string, assets: Asset[]) {
  const concurrency = assetUploadConcurrency(assets);
  for (const batch of assetUploadBatches(assets, concurrency)) {
    await Promise.all(
      batch.map((asset) =>
        env.ASSETS_BUCKET.put(`${r2Prefix}/${asset.path}`, asset.body, {
          httpMetadata: { contentType: asset.contentType },
        }),
      ),
    );
  }
}

async function writeDeploymentMetric(
  env: Env,
  input: Message,
  createdAt: Date,
  timing: DeploymentTiming,
  summary: DeploymentMetricSummary,
) {
  try {
    const now = new Date();
    const queuedMs = Math.max(0, timing.startedAt - createdAt.getTime());
    await drizzle(env.DB)
      .insert(deploymentMetrics)
      .values({
        deploymentId: input.deployment_id,
        projectId: input.project_id,
        userId: input.user_id,
        status: summary.status,
        errorCode: summary.errorCode ?? null,
        sourceBytes: summary.sourceBytes ?? null,
        fileCount: summary.fileCount ?? null,
        unpackedBytes: summary.unpackedBytes ?? null,
        queuedMs,
        downloadMs: timing.downloadMs,
        validateMs: timing.validateMs,
        uploadMs: timing.uploadMs,
        routeSyncMs: timing.routeSyncMs,
        routeCheckMs: timing.routeCheckMs,
        totalMs: elapsedMs(timing.startedAt),
        createdAt,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: deploymentMetrics.deploymentId,
        set: {
          status: summary.status,
          errorCode: summary.errorCode ?? null,
          sourceBytes: summary.sourceBytes ?? null,
          fileCount: summary.fileCount ?? null,
          unpackedBytes: summary.unpackedBytes ?? null,
          queuedMs,
          downloadMs: timing.downloadMs,
          validateMs: timing.validateMs,
          uploadMs: timing.uploadMs,
          routeSyncMs: timing.routeSyncMs,
          routeCheckMs: timing.routeCheckMs,
          totalMs: elapsedMs(timing.startedAt),
          updatedAt: now,
        },
      });
  } catch (error) {
    console.warn("Failed to write deployment metric", input.deployment_id, error);
  }
}

export function elapsedMs(startedAt: number, now = Date.now()) {
  return Math.max(0, now - startedAt);
}

export function assetUploadConcurrency(assets: Pick<Asset, "body">[]): number {
  if (assets.length === 0) {
    return ASSET_UPLOAD_DEFAULT_CONCURRENCY;
  }
  const totalBytes = assets.reduce((sum, asset) => sum + asset.body.byteLength, 0);
  const averageBytes = totalBytes / assets.length;
  if (averageBytes <= SMALL_ASSET_BYTES && assets.length >= ASSET_UPLOAD_MAX_CONCURRENCY) {
    return ASSET_UPLOAD_MAX_CONCURRENCY;
  }
  if (averageBytes >= LARGE_ASSET_BYTES) {
    return ASSET_UPLOAD_MIN_CONCURRENCY;
  }
  return ASSET_UPLOAD_DEFAULT_CONCURRENCY;
}

export function assetUploadBatches<T extends Pick<Asset, "body">>(
  assets: T[],
  concurrency = assetUploadConcurrency(assets),
): T[][] {
  const batches: T[][] = [];
  let batch: T[] = [];
  let batchBytes = 0;
  for (const asset of assets) {
    const assetBytes = asset.body.byteLength;
    if (
      batch.length > 0 &&
      (batch.length >= concurrency || batchBytes + assetBytes > ASSET_UPLOAD_MAX_BATCH_BYTES)
    ) {
      batches.push(batch);
      batch = [];
      batchBytes = 0;
    }
    batch.push(asset);
    batchBytes += assetBytes;
  }
  if (batch.length > 0) {
    batches.push(batch);
  }
  return batches;
}

async function cleanupSourceZip(env: Env, key: string | null) {
  if (!key) {
    return;
  }
  try {
    await env.TEMP_BUCKET.delete(key);
  } catch (error) {
    console.warn("Failed to cleanup source ZIP", key, error);
  }
}

async function syncProjectRoutes(
  env: Env,
  projectId: string,
  randomSubdomain: string,
  customSubdomain: string | null,
  route: Record<string, unknown>,
) {
  const routeJson = JSON.stringify(route);
  await env.ROUTES.put(randomSubdomain, routeJson);
  if (customSubdomain) {
    await env.ROUTES.put(customSubdomain, routeJson);
  }
  const domains = await drizzle(env.DB)
    .select({ domain: customDomains.domain, status: customDomains.status })
    .from(customDomains)
    .where(eq(customDomains.projectId, projectId));
  await Promise.all(
    domains
      .filter((domain) => domain.status !== "failed")
      .map((domain) => env.ROUTES.put(domain.domain, routeJson)),
  );
}

async function pruneDeploymentHistory(env: Env, projectId: string, keep: number) {
  const db = drizzle(env.DB);
  const keptRows = await db
    .select({ id: deployments.id })
    .from(deployments)
    .where(and(eq(deployments.projectId, projectId), eq(deployments.status, "success")))
    .orderBy(desc(deployments.createdAt))
    .limit(keep);
  const keepIds = keptRows.map((row) => row.id);
  if (keepIds.length === 0) {
    return;
  }
  const pruneRows = await db
    .select({ id: deployments.id, r2Prefix: deployments.r2Prefix })
    .from(deployments)
    .where(
      and(
        eq(deployments.projectId, projectId),
        ne(deployments.status, "pruned"),
        ne(deployments.status, "uploading"),
        ne(deployments.status, "pending"),
        ne(deployments.status, "validating"),
        ne(deployments.status, "deploying"),
        not(inArray(deployments.id, keepIds)),
      ),
    );
  await db
    .update(deployments)
    .set({ status: "pruned", updatedAt: new Date() })
    .where(
      and(
        eq(deployments.projectId, projectId),
        ne(deployments.status, "pruned"),
        ne(deployments.status, "uploading"),
        ne(deployments.status, "pending"),
        ne(deployments.status, "validating"),
        ne(deployments.status, "deploying"),
        not(inArray(deployments.id, keepIds)),
      ),
    );
  await Promise.all(
    pruneRows
      .filter((deployment) => deployment.r2Prefix)
      .map((deployment) =>
        assetMaintenanceQueue(env).send(
          {
            type: "asset_prune",
            project_id: projectId,
            deployment_id: deployment.id,
            r2_prefix: deployment.r2Prefix,
          },
          { delaySeconds: ASSET_PRUNE_DELAY_SECONDS },
        ),
      ),
  );
}

export function validateZip(zip: Uint8Array, limits: DeployLimits): Asset[] {
  const manifest = preflightZip(zip, limits);
  const files = unzipSync(zip);
  const assets: Asset[] = [];
  let total = 0;
  let maxFileBytes = 0;
  for (const [rawPath, body] of Object.entries(files)) {
    const path = rawPath.replace(/\\/g, "/");
    validateZipPath(path);
    if (path.endsWith("/") || path.startsWith("__MACOSX/")) {
      continue;
    }
    total += body.byteLength;
    maxFileBytes = Math.max(maxFileBytes, body.byteLength);
    if (total > limits.unpackedMaxBytes) {
      throw new VnextError("UNPACKED_TOO_LARGE", "Unpacked ZIP is too large.", {
        max_bytes: limits.unpackedMaxBytes,
      });
    }
    if (body.byteLength > limits.maxSingleFileBytes) {
      throw new VnextError("UNPACKED_TOO_LARGE", "Single file is too large.", {
        max_bytes: limits.maxSingleFileBytes,
        path,
      });
    }
    if (assets.length >= limits.maxFileCount) {
      throw new VnextError("TOO_MANY_FILES", "Too many files.", {
        max_files: limits.maxFileCount,
      });
    }
    assets.push({ path, body, contentType: contentTypeFor(path) });
  }
  if (assets.length !== manifest.fileCount) {
    throw new VnextError("ZIP_INVALID_ENTRY", "ZIP file count changed during extraction.");
  }
  if (total !== manifest.totalUnpackedBytes || maxFileBytes !== manifest.maxFileBytes) {
    throw new VnextError("ZIP_INVALID_ENTRY", "ZIP size metadata changed during extraction.");
  }
  const normalized = normalizeRoot(assets);
  if (!manifest.hasIndexHtml && !normalized.some((asset) => asset.path === "index.html")) {
    throw new VnextError("INDEX_HTML_MISSING", "index.html is missing.");
  }
  return normalized;
}

export function validateHtmlArtifact(html: Uint8Array, limits: DeployLimits): Asset[] {
  if (html.byteLength > limits.unpackedMaxBytes) {
    throw new VnextError("UNPACKED_TOO_LARGE", "Deployment artifact is too large.", {
      max_bytes: limits.unpackedMaxBytes,
    });
  }
  if (html.byteLength > limits.maxSingleFileBytes) {
    throw new VnextError("UNPACKED_TOO_LARGE", "Single file is too large.", {
      max_bytes: limits.maxSingleFileBytes,
      path: "index.html",
    });
  }
  const prefix = new TextDecoder().decode(html.subarray(0, Math.min(html.byteLength, 4096)));
  if (!/<!doctype\s+html|<html[\s>]/i.test(prefix)) {
    throw new VnextError("HTML_INVALID", "HTML file is invalid.");
  }
  return [{ path: "index.html", body: html, contentType: "text/html; charset=utf-8" }];
}

function validateArtifact(source: Uint8Array, key: string, limits: DeployLimits): Asset[] {
  if (key.toLowerCase().endsWith("/source.html")) {
    return validateHtmlArtifact(source, limits);
  }
  return validateZip(source, limits);
}

export async function resolveDeployLimits(env: Env): Promise<DeployLimits> {
  const cached = parseDeployLimits(await readJsonKv(env.CONFIG, DEPLOY_LIMITS_SETTING_KEY));
  if (cached) {
    return cached;
  }

  const [row] = await drizzle(env.DB)
    .select({ valueJson: systemSettings.valueJson })
    .from(systemSettings)
    .where(eq(systemSettings.key, DEPLOY_LIMITS_SETTING_KEY))
    .limit(1);

  const stored = parseDeployLimits(row?.valueJson);
  if (!stored) {
    throw new VnextError("INTERNAL_ERROR", "Deploy limits are not configured.", {
      setting_key: DEPLOY_LIMITS_SETTING_KEY,
    });
  }
  await env.CONFIG.put(DEPLOY_LIMITS_SETTING_KEY, JSON.stringify(row?.valueJson));
  return stored;
}

async function readJsonKv(kv: KVNamespace, key: string): Promise<unknown> {
  const raw = await kv.get(key);
  if (!raw) {
    return null;
  }
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

function parseDeployLimits(value: unknown): DeployLimits | null {
  const raw = value as Partial<{
    unpacked_max_bytes: unknown;
    max_file_count: unknown;
    max_single_file_bytes: unknown;
  }> | null;
  const unpackedMaxBytes = positiveInteger(raw?.unpacked_max_bytes);
  const maxFileCount = positiveInteger(raw?.max_file_count);
  const maxSingleFileBytes = positiveInteger(raw?.max_single_file_bytes);
  if (!unpackedMaxBytes || !maxFileCount || !maxSingleFileBytes) {
    return null;
  }
  return { unpackedMaxBytes, maxFileCount, maxSingleFileBytes };
}

function routeMaintenanceQueue(env: Env): Queue {
  return env.ROUTE_MAINTENANCE_QUEUE ?? env.MAINTENANCE_QUEUE;
}

function assetMaintenanceQueue(env: Env): Queue {
  return env.ASSET_MAINTENANCE_QUEUE ?? env.MAINTENANCE_QUEUE;
}

async function resolveUserPlanRouteMetadata(
  env: Env,
  userId: string,
): Promise<UserPlanRouteMetadata> {
  const db = drizzle(env.DB);
  const [row] = await db
    .select({ user: users, plan: plans })
    .from(users)
    .leftJoin(plans, eq(plans.id, users.planId))
    .where(eq(users.id, userId))
    .limit(1);
  const planCode = effectivePlan(row?.user?.plan, row?.user?.planExpiresAt ?? null);
  const planId = planCode === "free" ? "plan_free" : row?.user?.planId;
  if (!planId) {
    throw new VnextError("INTERNAL_ERROR", "Plan config not found.");
  }
  return {
    entitlements: entitlementsFromPlanConfig(await getPlanConfig(env, planId)),
    planExpiresAt: row?.user?.planExpiresAt ?? null,
  };
}

async function getPlanConfig(env: Env, planId: string): Promise<PlanConfig> {
  const cache = await readPlansCache(env);
  const cachedPlan = cache?.plans.find((plan) => plan.id === planId);
  if (cachedPlan) {
    return cachedPlan;
  }
  const rows = await drizzle(env.DB).select().from(plans);
  if (rows.length === 0) {
    throw new VnextError("INTERNAL_ERROR", "Plan config not found.");
  }
  const rebuilt: PlansConfigCache = {
    version: 1,
    updatedAt: new Date().toISOString(),
    plans: rows.map((row) => ({
      id: row.id,
      code: row.code,
      name: row.name,
      // description 字段已废弃，不再映射
      priceCents: row.priceCents,
      yearlyPriceCents: row.yearlyPriceCents,
      originalPriceCents: row.originalPriceCents,
      originalYearlyPriceCents: row.originalYearlyPriceCents,
      // promoPriceCents 和 promoYearlyPriceCents 已废弃，不再映射
      // promoPriceCents: row.promoPriceCents,
      // promoYearlyPriceCents: row.promoYearlyPriceCents,
      promoActive: row.promoActive,
      promoEndsAt: row.promoEndsAt,
      currency: row.currency,
      billingPeriod: row.billingPeriod,
      projectLimit: row.projectLimit,
      deploysPerDay: row.deploysPerDay,
      uploadMaxBytes: row.uploadMaxBytes,
      deploymentKeepCount: row.deploymentKeepCount,
      logsRetentionDays: row.logsRetentionDays,
      allowRollback: row.allowRollback,
      allowCustomSubdomain: row.allowCustomSubdomain,
      allowCustomDomain: row.allowCustomDomain,
      allowPasswordAccess: row.allowPasswordAccess,
      showAttributionBadge: row.showAttributionBadge,
    })),
  };
  await env.CONFIG.put(PLANS_CONFIG_KV_KEY, JSON.stringify(rebuilt));
  const plan = rebuilt.plans.find((item) => item.id === planId);
  if (!plan) {
    throw new VnextError("INTERNAL_ERROR", "Plan config not found.");
  }
  return plan;
}

async function readPlansCache(env: Env): Promise<PlansConfigCache | null> {
  const raw = await env.CONFIG.get(PLANS_CONFIG_KV_KEY);
  if (!raw) {
    return null;
  }
  try {
    const parsed = JSON.parse(raw) as PlansConfigCache;
    return parsed.version === 1 && Array.isArray(parsed.plans) ? parsed : null;
  } catch {
    return null;
  }
}

function preflightZip(zip: Uint8Array, limits: DeployLimits): ZipManifest {
  const eocdOffset = findEndOfCentralDirectory(zip);
  if (eocdOffset < 0) {
    throw new VnextError("ZIP_INVALID_ENTRY", "Invalid ZIP directory.");
  }
  const entryCount = readUint16(zip, eocdOffset + 10);
  const centralDirectorySize = readUint32(zip, eocdOffset + 12);
  const centralDirectoryOffset = readUint32(zip, eocdOffset + 16);
  if (
    entryCount === 0xffff ||
    centralDirectorySize === 0xffffffff ||
    centralDirectoryOffset === 0xffffffff
  ) {
    throw new VnextError("ZIP_INVALID_ENTRY", "ZIP64 archives are not supported in V1.");
  }
  if (
    centralDirectoryOffset < 0 ||
    centralDirectorySize < 0 ||
    centralDirectoryOffset + centralDirectorySize > zip.byteLength
  ) {
    throw new VnextError("ZIP_INVALID_ENTRY", "Invalid ZIP directory bounds.");
  }

  const decoder = new TextDecoder("utf-8", { fatal: false });
  let offset = centralDirectoryOffset;
  let fileCount = 0;
  let totalUnpacked = 0;
  let maxFileBytes = 0;
  const candidatePaths: string[] = [];
  for (let index = 0; index < entryCount; index++) {
    if (offset + 46 > zip.byteLength || readUint32(zip, offset) !== 0x02014b50) {
      throw new VnextError("ZIP_INVALID_ENTRY", "Invalid ZIP entry.");
    }
    const flags = readUint16(zip, offset + 8);
    const compressionMethod = readUint16(zip, offset + 10);
    const compressedSize = readUint32(zip, offset + 20);
    const uncompressedSize = readUint32(zip, offset + 24);
    const filenameLength = readUint16(zip, offset + 28);
    const extraLength = readUint16(zip, offset + 30);
    const commentLength = readUint16(zip, offset + 32);
    const nextOffset = offset + 46 + filenameLength + extraLength + commentLength;
    if (nextOffset > zip.byteLength) {
      throw new VnextError("ZIP_INVALID_ENTRY", "Invalid ZIP entry bounds.");
    }
    const filename = decoder.decode(zip.subarray(offset + 46, offset + 46 + filenameLength));
    const path = filename.replace(/\\/g, "/");
    validateZipPath(path);
    if ((flags & 0x1) !== 0) {
      throw new VnextError("ZIP_INVALID_ENTRY", "Encrypted ZIP entries are not supported.");
    }
    if (compressionMethod !== 0 && compressionMethod !== 8) {
      throw new VnextError("ZIP_INVALID_ENTRY", "Unsupported ZIP compression method.");
    }
    if (compressedSize === 0xffffffff || uncompressedSize === 0xffffffff) {
      throw new VnextError("ZIP_INVALID_ENTRY", "ZIP64 entries are not supported in V1.");
    }
    if (!path.endsWith("/") && !path.startsWith("__MACOSX/")) {
      fileCount += 1;
      totalUnpacked += uncompressedSize;
      maxFileBytes = Math.max(maxFileBytes, uncompressedSize);
      candidatePaths.push(path);
      if (fileCount > limits.maxFileCount) {
        throw new VnextError("TOO_MANY_FILES", "Too many files.", {
          max_files: limits.maxFileCount,
        });
      }
      if (uncompressedSize > limits.maxSingleFileBytes) {
        throw new VnextError("UNPACKED_TOO_LARGE", "Single file is too large.", {
          max_bytes: limits.maxSingleFileBytes,
          path,
        });
      }
      if (totalUnpacked > limits.unpackedMaxBytes) {
        throw new VnextError("UNPACKED_TOO_LARGE", "Unpacked ZIP is too large.", {
          max_bytes: limits.unpackedMaxBytes,
        });
      }
    }
    offset = nextOffset;
  }
  return {
    fileCount,
    totalUnpackedBytes: totalUnpacked,
    maxFileBytes,
    hasIndexHtml: normalizedPathsHaveIndex(candidatePaths),
  };
}

function findEndOfCentralDirectory(zip: Uint8Array): number {
  const minOffset = Math.max(0, zip.byteLength - 22 - 0xffff);
  for (let offset = zip.byteLength - 22; offset >= minOffset; offset--) {
    if (readUint32(zip, offset) === 0x06054b50) {
      return offset;
    }
  }
  return -1;
}

function readUint16(bytes: Uint8Array, offset: number): number {
  return bytes[offset] | (bytes[offset + 1] << 8);
}

function readUint32(bytes: Uint8Array, offset: number): number {
  return (
    (bytes[offset] |
      (bytes[offset + 1] << 8) |
      (bytes[offset + 2] << 16) |
      (bytes[offset + 3] << 24)) >>>
    0
  );
}

function positiveInteger(value: unknown): number | null {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

function validateZipPath(path: string) {
  if (path.includes("..") || path.startsWith("/") || path.includes("\0")) {
    throw new VnextError("ZIP_PATH_TRAVERSAL", "Unsafe ZIP path.");
  }
}

function normalizeRoot(assets: Asset[]): Asset[] {
  if (assets.some((asset) => asset.path === "index.html")) {
    return assets;
  }
  const roots = new Set(assets.map((asset) => asset.path.split("/")[0]).filter(Boolean));
  if (roots.size !== 1) {
    return assets;
  }
  const [root] = [...roots];
  const prefix = `${root}/`;
  const stripped = assets
    .filter((asset) => asset.path.startsWith(prefix))
    .map((asset) => ({ ...asset, path: asset.path.slice(prefix.length) }));
  return stripped.some((asset) => asset.path === "index.html") ? stripped : assets;
}

function normalizedPathsHaveIndex(paths: string[]) {
  if (paths.includes("index.html")) {
    return true;
  }
  const roots = new Set(paths.map((path) => path.split("/")[0]).filter(Boolean));
  if (roots.size !== 1) {
    return false;
  }
  const [root] = [...roots];
  const prefix = `${root}/`;
  return paths.some(
    (path) => path.startsWith(prefix) && path.slice(prefix.length) === "index.html",
  );
}

export function scanBlockedContent(assets: Asset[], env: Pick<Env, "BLOCKED_CONTENT_TERMS">) {
  const terms = parseBlockedTerms(env.BLOCKED_CONTENT_TERMS);
  if (terms.length === 0) {
    return;
  }
  const decoder = new TextDecoder("utf-8", { fatal: false });
  let scannedBytes = 0;
  for (const asset of assets) {
    if (!shouldScanContent(asset.path)) {
      continue;
    }
    if (scannedBytes >= MAX_SCAN_BYTES_PER_DEPLOYMENT) {
      return;
    }
    const remainingBytes = MAX_SCAN_BYTES_PER_DEPLOYMENT - scannedBytes;
    const bytesToScan = Math.min(asset.body.byteLength, MAX_SCAN_BYTES_PER_FILE, remainingBytes);
    scannedBytes += bytesToScan;
    const text = decoder.decode(asset.body.slice(0, bytesToScan)).toLowerCase();
    const matchedTerm = terms.find((term) => text.includes(term));
    if (matchedTerm) {
      throw new VnextError("CONTENT_BLOCKED", "Deployment content is blocked.", {
        path: asset.path,
        term_hash: hashTermForLog(matchedTerm),
      });
    }
  }
}

function parseBlockedTerms(raw: string | undefined): string[] {
  if (!raw) {
    return [];
  }
  return raw
    .split(/[\n,]/)
    .map((term) => term.trim().toLowerCase())
    .filter(Boolean);
}

function shouldScanContent(path: string): boolean {
  return path.endsWith(".html") || path.endsWith(".js") || path.endsWith(".json");
}

function hashTermForLog(term: string): string {
  let hash = 5381;
  for (const char of term) {
    hash = (hash * 33) ^ char.charCodeAt(0);
  }
  return (hash >>> 0).toString(16);
}

async function markFailed(env: Env, input: Message, error: unknown) {
  const code = error instanceof VnextError ? error.code : "INTERNAL_ERROR";
  const message = error instanceof Error ? error.message : "Internal error.";
  const db = drizzle(env.DB);
  const [project] = await db
    .select()
    .from(projects)
    .where(eq(projects.id, input.project_id))
    .limit(1);
  if (!project) {
    return;
  }
  if (project.currentDeploymentId) {
    await db
      .update(deployments)
      .set({ status: "failed", errorCode: code, errorMessage: message, updatedAt: new Date() })
      .where(eq(deployments.id, input.deployment_id));
    await db
      .update(projects)
      .set({ routeStatus: "deploy_failed", updatedAt: new Date() })
      .where(eq(projects.id, input.project_id));
    return;
  }
  const now = new Date();
  await db.delete(subdomainBindings).where(eq(subdomainBindings.projectId, input.project_id));
  await db
    .update(projects)
    .set({ status: "deleted", deletedAt: now, updatedAt: now })
    .where(eq(projects.id, input.project_id));
  await db
    .update(deployments)
    .set({ status: "failed", errorCode: code, errorMessage: message, updatedAt: now })
    .where(eq(deployments.id, input.deployment_id));
}

async function unlock(env: Env, projectId: string, owner: string) {
  const id = env.PROJECT_LOCK_DO.idFromName(projectId);
  await env.PROJECT_LOCK_DO.get(id).fetch("https://project-lock/unlock", {
    method: "POST",
    body: JSON.stringify({ owner }),
  });
}

async function probeUrl(url: string): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ROUTE_PROBE_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      method: "GET",
      headers: { accept: "text/html" },
      signal: controller.signal,
    });
    return response.ok && (response.headers.get("content-type") ?? "").includes("text/html");
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const copy = new Uint8Array(bytes);
  const digest = await crypto.subtle.digest("SHA-256", copy.buffer);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function contentTypeFor(path: string): string {
  if (path.endsWith(".html")) return "text/html; charset=utf-8";
  if (path.endsWith(".js")) return "application/javascript; charset=utf-8";
  if (path.endsWith(".css")) return "text/css; charset=utf-8";
  if (path.endsWith(".json")) return "application/json; charset=utf-8";
  if (path.endsWith(".svg")) return "image/svg+xml";
  if (path.endsWith(".png")) return "image/png";
  if (path.endsWith(".jpg") || path.endsWith(".jpeg")) return "image/jpeg";
  if (path.endsWith(".webp")) return "image/webp";
  if (path.endsWith(".ico")) return "image/x-icon";
  if (path.endsWith(".woff2")) return "font/woff2";
  return "application/octet-stream";
}
