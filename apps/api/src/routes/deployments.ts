import {
  VnextError,
  completeUploadSchema,
  createDeploymentSchema,
  createTimeId,
  rollbackDeploymentSchema,
} from "@vnext/shared";
import { deployments, projects, rollbackEvents } from "@vnext/shared/db/schema";
import { and, desc, eq, lt, ne, or } from "drizzle-orm";
import { Hono } from "hono";
import { requireUser } from "../lib/auth.js";
import { createDb } from "../lib/db.js";
import { type AppContext, getNumber, jsonOk } from "../lib/http.js";
import { deployQueue } from "../lib/queues.js";
import { createR2PutSignedUrl } from "../lib/r2-presign.js";
import { assertRateLimit } from "../lib/rate-limit.js";
import { jsonValidator } from "../lib/validation.js";
import type { Env, Variables } from "../types.js";
import { putProjectRoutes, requireOwnerProject, urlFor } from "./projects.js";

export const deploymentRoutes = new Hono<{ Bindings: Env; Variables: Variables }>();

const DEFAULT_PROJECT_LOCK_TTL_SECONDS = 30 * 60;

deploymentRoutes.use("/projects/:project_id/deployments", requireUser);
deploymentRoutes.use("/deployments/:deployment_id/complete-upload", requireUser);
deploymentRoutes.use("/deployments/:deployment_id", requireUser);
deploymentRoutes.use("/projects/:project_id/rollback", requireUser);

deploymentRoutes.post(
  "/projects/:project_id/deployments",
  jsonValidator(createDeploymentSchema),
  async (c) => {
    const user = c.get("user");
    if (!user) {
      throw new VnextError("UNAUTHORIZED", "Login required.");
    }
    const input = c.req.valid("json");
    await assertDeployAllowed(c);
    const deployPerMinute = Number((await c.env.CONFIG.get("rate_limit_deploy")) ?? "10");
    await assertRateLimit(
      c,
      `deploy-minute:${user.id}`,
      deployPerMinute,
      60,
      "DEPLOY_RATE_LIMITED",
    );
    await assertRateLimit(
      c,
      `deploy-create:${user.id}`,
      user.entitlements.deploysPerDay,
      24 * 3600,
      "DEPLOY_RATE_LIMITED",
    );
    const project = await requireOwnerProject(c.env, user.id, c.req.param("project_id"));
    await expireStaleDeployments(c.env, project.id);

    const artifactType: "zip" | "html" = input.artifact_type ?? "zip";
    if (!isSupportedArtifact(input.filename, artifactType)) {
      throw new VnextError("ARTIFACT_TYPE_INVALID", "Unsupported deployment artifact type.", {
        artifact_type: artifactType,
      });
    }

    const maxBytes = user.entitlements.uploadMaxBytes;
    if (input.file_size > maxBytes) {
      throw new VnextError("ARTIFACT_TOO_LARGE", "Deployment artifact is too large.", {
        max_bytes: maxBytes,
      });
    }

    const deploymentId = createTimeId("d");

    try {
      const now = new Date();
      const key = `${user.id}/${project.id}/${deploymentId}/${sourceObjectName(artifactType)}`;
      const contentType = contentTypeForArtifact(artifactType);
      await createDb(c.env)
        .insert(deployments)
        .values({
          id: deploymentId,
          projectId: project.id,
          userId: user.id,
          status: "uploading",
          source: input.source,
          sourceZipBucket: c.env.TEMP_BUCKET_NAME || "vnext-temp",
          sourceZipKey: key,
          sourceZipSize: input.file_size,
          sourceZipSha256: input.sha256,
          url: urlFor(c.env, project.customSubdomain ?? project.randomSubdomain),
          createdAt: now,
          updatedAt: now,
        });
      const expiresInSeconds = getNumber(c.env.R2_UPLOAD_EXPIRES_SECONDS, 600);
      const uploadUrl = await createUploadUrl(c, key, expiresInSeconds, contentType);
      return jsonOk(c, {
        deployment_id: deploymentId,
        artifact_type: artifactType,
        upload: {
          provider: "r2",
          bucket: c.env.TEMP_BUCKET_NAME || "vnext-temp",
          key,
          upload_url: uploadUrl,
          upload_headers: {
            "content-type": contentType,
          },
          expires_in_seconds: expiresInSeconds,
        },
      });
    } catch (error) {
      await createDb(c.env)
        .update(deployments)
        .set({
          status: "failed",
          errorCode: error instanceof VnextError ? error.code : "INTERNAL_ERROR",
          errorMessage: error instanceof Error ? error.message : "Deployment setup failed.",
          updatedAt: new Date(),
        })
        .where(eq(deployments.id, deploymentId));
      throw error;
    }
  },
);

deploymentRoutes.post(
  "/deployments/:deployment_id/complete-upload",
  jsonValidator(completeUploadSchema),
  async (c) => {
    const user = c.get("user");
    if (!user) {
      throw new VnextError("UNAUTHORIZED", "Login required.");
    }
    const deployment = await requireOwnerDeployment(c.env, user.id, c.req.param("deployment_id"));
    if (deployment.status !== "uploading") {
      throw new VnextError("DEPLOYMENT_STATE_INVALID", "Deployment is not waiting for upload.", {
        status: deployment.status,
      });
    }
    if (!deployment.sourceZipKey) {
      throw new VnextError("UPLOAD_NOT_FOUND", "Upload key missing.");
    }
    const object = await c.env.TEMP_BUCKET.head(deployment.sourceZipKey);
    if (!object) {
      throw new VnextError("UPLOAD_NOT_FOUND", "Uploaded ZIP file was not found.");
    }
    if (deployment.sourceZipSize && object.size !== deployment.sourceZipSize) {
      throw new VnextError("UPLOAD_SIZE_MISMATCH", "Uploaded ZIP size mismatch.");
    }

    await acquireProjectLock(c, deployment.projectId, deployment.id);
    try {
      await createDb(c.env)
        .update(deployments)
        .set({ status: "pending", updatedAt: new Date() })
        .where(and(eq(deployments.id, deployment.id), eq(deployments.status, "uploading")));
      await deployQueue(c.env, {
        plan: user.plan,
        fileSize: deployment.sourceZipSize,
      }).send({
        deployment_id: deployment.id,
        project_id: deployment.projectId,
        user_id: user.id,
      });
      return jsonOk(c, { status: "pending" });
    } catch (error) {
      await unlockProject(c, deployment.projectId, deployment.id);
      throw error;
    }
  },
);

deploymentRoutes.get("/deployments/:deployment_id", async (c) => {
  const user = c.get("user");
  const deployment = await requireOwnerDeployment(c.env, user?.id, c.req.param("deployment_id"));
  return jsonOk(c, {
    id: deployment.id,
    project_id: deployment.projectId,
    status: deployment.status,
    url: deployment.url,
    error_code: deployment.errorCode,
    error_message: deployment.errorMessage,
    created_at: deployment.createdAt,
    finished_at: deployment.finishedAt,
  });
});

deploymentRoutes.get("/projects/:project_id/deployments", async (c) => {
  const user = c.get("user");
  const project = await requireOwnerProject(c.env, user?.id, c.req.param("project_id"));
  const limit = user?.entitlements.deploymentKeepCount ?? 1;
  const rows = await createDb(c.env)
    .select()
    .from(deployments)
    .where(and(eq(deployments.projectId, project.id), ne(deployments.status, "pruned")))
    .orderBy(desc(deployments.createdAt))
    .limit(limit);
  return jsonOk(c, {
    items: rows.map((deployment) => ({
      id: deployment.id,
      status: deployment.status,
      source: deployment.source,
      url: deployment.url,
      error_code: deployment.errorCode,
      error_message: deployment.errorMessage,
      created_at: deployment.createdAt,
      finished_at: deployment.finishedAt,
      can_rollback:
        Boolean(user?.entitlements.allowRollback) &&
        deployment.status === "success" &&
        deployment.id !== project.currentDeploymentId,
    })),
  });
});

deploymentRoutes.post(
  "/projects/:project_id/rollback",
  jsonValidator(rollbackDeploymentSchema),
  async (c) => {
    const user = c.get("user");
    if (!user) {
      throw new VnextError("UNAUTHORIZED", "Login required.");
    }
    if (!user.entitlements.allowRollback) {
      throw new VnextError("ROLLBACK_NOT_ALLOWED", "Rollback is a Pro feature.");
    }

    const project = await requireOwnerProject(c.env, user.id, c.req.param("project_id"));
    if (!project.currentDeploymentId) {
      throw new VnextError("ROLLBACK_TARGET_INVALID", "Project has no active deployment.");
    }

    const targetDeploymentId = c.req.valid("json").target_deployment_id;
    if (targetDeploymentId === project.currentDeploymentId) {
      throw new VnextError("ROLLBACK_TARGET_INVALID", "Target deployment is already current.");
    }

    const db = createDb(c.env);
    const [target] = await db
      .select()
      .from(deployments)
      .where(
        and(
          eq(deployments.id, targetDeploymentId),
          eq(deployments.projectId, project.id),
          eq(deployments.userId, user.id),
          eq(deployments.status, "success"),
        ),
      )
      .limit(1);
    if (!target?.r2Prefix) {
      throw new VnextError("ROLLBACK_TARGET_NOT_FOUND", "Rollback target was not found.");
    }

    const history = await db
      .select({ id: deployments.id })
      .from(deployments)
      .where(and(eq(deployments.projectId, project.id), eq(deployments.status, "success")))
      .orderBy(desc(deployments.createdAt))
      .limit(user.entitlements.deploymentKeepCount);
    if (!history.some((deployment) => deployment.id === target.id)) {
      throw new VnextError("ROLLBACK_TARGET_INVALID", "Rollback target is outside retention.");
    }

    const rollbackId = createTimeId("rb");
    await acquireProjectLock(c, project.id, rollbackId, "ROLLBACK_CONFLICT");
    try {
      const now = new Date();
      await db.insert(rollbackEvents).values({
        id: rollbackId,
        projectId: project.id,
        userId: user.id,
        fromDeploymentId: project.currentDeploymentId,
        toDeploymentId: target.id,
        status: "success",
        createdAt: now,
      });

      const route: Record<string, unknown> = {
        project_id: project.id,
        deployment_id: target.id,
        r2_prefix: target.r2Prefix,
        plan: user.plan,
        show_attribution_badge: user.entitlements.showAttributionBadge,
        plan_expires_at: user.planExpiresAt?.toISOString() ?? null,
        updated_at: now.toISOString(),
      };
      if (project.passwordEnabled && project.accessPassword) {
        route.password_enabled = true;
        route.password = project.accessPassword;
      }
      try {
        await putProjectRoutes(
          c.env,
          project.id,
          project.randomSubdomain,
          project.customSubdomain,
          route,
        );
      } catch (error) {
        await db
          .update(rollbackEvents)
          .set({ status: "failed", errorCode: "ROLLBACK_KV_UPDATE_FAILED" })
          .where(eq(rollbackEvents.id, rollbackId));
        throw new VnextError("ROLLBACK_KV_UPDATE_FAILED", "Failed to update gateway route.", {
          cause: error instanceof Error ? error.message : String(error),
        });
      }

      const url = urlFor(c.env, project.customSubdomain ?? project.randomSubdomain);
      await db
        .update(projects)
        .set({
          currentDeploymentId: target.id,
          previousDeploymentId: project.currentDeploymentId,
          routeStatus: "synced",
          status: "active",
          isOnline: true,
          offlineAt: null,
          updatedAt: now,
        })
        .where(eq(projects.id, project.id));
      await db
        .update(deployments)
        .set({ url, updatedAt: now })
        .where(eq(deployments.id, target.id));

      return jsonOk(c, {
        rollback_id: rollbackId,
        project_id: project.id,
        deployment_id: target.id,
        previous_deployment_id: project.currentDeploymentId,
        url,
        status: "success",
      });
    } finally {
      await unlockProject(c, project.id, rollbackId);
    }
  },
);

async function expireStaleDeployments(env: Env, projectId: string) {
  const staleBefore = new Date(Date.now() - 5 * 60 * 1000);
  await createDb(env)
    .update(deployments)
    .set({
      status: "failed",
      errorCode: "JOB_TIMEOUT",
      errorMessage: "Deployment job timed out.",
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(deployments.projectId, projectId),
        lt(deployments.updatedAt, staleBefore),
        or(
          eq(deployments.status, "uploading"),
          eq(deployments.status, "pending"),
          eq(deployments.status, "validating"),
          eq(deployments.status, "deploying"),
        ),
      ),
    );
}

async function requireOwnerDeployment(env: Env, userId: string | undefined, deploymentId: string) {
  if (!userId) {
    throw new VnextError("UNAUTHORIZED", "Login required.");
  }
  const [deployment] = await createDb(env)
    .select()
    .from(deployments)
    .where(and(eq(deployments.id, deploymentId), eq(deployments.userId, userId)))
    .limit(1);
  if (!deployment) {
    throw new VnextError("NOT_FOUND", "Deployment not found.");
  }
  return deployment;
}

async function createUploadUrl(
  c: AppContext,
  key: string,
  expiresInSeconds: number,
  contentType: string,
): Promise<string> {
  if (!c.env.R2_ACCOUNT_ID || !c.env.R2_ACCESS_KEY_ID || !c.env.R2_SECRET_ACCESS_KEY) {
    throw new VnextError("INTERNAL_ERROR", "R2 upload credentials are not configured.", {
      missing: ["R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY"],
    });
  }
  const bucketName = c.env.TEMP_BUCKET_NAME || "vnext-temp";
  return createR2PutSignedUrl({
    accountId: c.env.R2_ACCOUNT_ID,
    accessKeyId: c.env.R2_ACCESS_KEY_ID,
    secretAccessKey: c.env.R2_SECRET_ACCESS_KEY,
    bucket: bucketName,
    key,
    expiresInSeconds,
    contentType,
  });
}

function isSupportedArtifact(filename: string, artifactType: "zip" | "html") {
  const normalized = filename.toLowerCase();
  return artifactType === "zip" ? normalized.endsWith(".zip") : normalized.endsWith(".html");
}

function sourceObjectName(artifactType: "zip" | "html") {
  return artifactType === "zip" ? "source.zip" : "source.html";
}

function contentTypeForArtifact(artifactType: "zip" | "html") {
  return artifactType === "zip" ? "application/zip" : "text/html; charset=utf-8";
}

async function acquireProjectLock(
  c: AppContext,
  projectId: string,
  owner: string,
  conflictCode: "DEPLOY_CONFLICT" | "ROLLBACK_CONFLICT" = "DEPLOY_CONFLICT",
) {
  const ttlSeconds = getNumber(c.env.PROJECT_LOCK_TTL_SECONDS, DEFAULT_PROJECT_LOCK_TTL_SECONDS);
  const id = c.env.PROJECT_LOCK_DO.idFromName(projectId);
  const response = await c.env.PROJECT_LOCK_DO.get(id).fetch("https://project-lock/lock", {
    method: "POST",
    body: JSON.stringify({ owner, ttlSeconds }),
  });
  if (response.status === 409) {
    throw new VnextError(conflictCode, "Current project has a deployment or rollback in progress.");
  }
  if (!response.ok) {
    throw new VnextError("INTERNAL_ERROR", "Project lock service failed.");
  }
}

async function unlockProject(c: AppContext, projectId: string, owner: string) {
  const id = c.env.PROJECT_LOCK_DO.idFromName(projectId);
  await c.env.PROJECT_LOCK_DO.get(id).fetch("https://project-lock/unlock", {
    method: "POST",
    body: JSON.stringify({ owner }),
  });
}

async function assertDeployAllowed(c: AppContext) {
  const maintenance = (await c.env.CONFIG.get("maintenance_mode")) === "true";
  if (!maintenance) {
    return;
  }
  const retryAfter = Number((await c.env.CONFIG.get("maintenance_retry_after_seconds")) ?? "300");
  const retryAfterSeconds = Number.isFinite(retryAfter) ? retryAfter : 300;
  c.header("Retry-After", String(retryAfterSeconds));
  throw new VnextError("MAINTENANCE_MODE", "Service is under maintenance.", {
    retry_after_seconds: retryAfterSeconds,
  });
}
