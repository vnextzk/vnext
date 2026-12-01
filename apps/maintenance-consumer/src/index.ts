import {
  PLANS_CONFIG_KV_KEY,
  type PlanConfig,
  type PlanEntitlements,
  type PlansConfigCache,
  createId,
  effectivePlan,
  entitlementsFromPlanConfig,
} from "@vnext/shared";
import {
  auditEvents,
  customDomains,
  dailyProjectStats,
  deployments,
  plans,
  projects,
  reclaimFreePlanDomainEntitlements,
  siteTraffic,
  subdomainBindings,
  users,
} from "@vnext/shared/db/schema";
import { and, desc, eq, inArray, lt, lte, ne, not, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";

const PLAN_EXPIRY_BATCH_SIZE = 50;
const ROUTE_CHECK_MAX_ATTEMPTS = 6;
const ROUTE_CHECK_RETRY_DELAYS_SECONDS = [5, 10, 20, 40, 60];
const ROUTE_PROBE_TIMEOUT_MS = 8000;
const TRAFFIC_UV_BITMAP_BITS = 65_536;

type Env = {
  DB: D1Database;
  ASSETS_BUCKET: R2Bucket;
  TEMP_BUCKET: R2Bucket;
  ROUTES: KVNamespace;
  CONFIG: KVNamespace;
  MAINTENANCE_QUEUE: Queue<Message>;
  ROUTE_MAINTENANCE_QUEUE?: Queue<Message>;
  ASSET_MAINTENANCE_QUEUE?: Queue<Message>;
  STATS_QUEUE?: Queue<Message>;
  APP_BASE_DOMAIN: string;
};

type Message =
  | { type: "route_sync"; project_id: string; deployment_id: string }
  | { type: "route_check"; project_id: string; deployment_id: string; attempt?: number }
  | { type: "asset_prune"; project_id: string; deployment_id: string; r2_prefix: string }
  | { type: "stats_retention" }
  | { type: "stats"; project_id: string; deployment_id?: string; date: string; html_pv: number }
  | {
      type: "html_traffic";
      project_id: string;
      deployment_id?: string;
      domain: string;
      ip: string;
      date: string;
      html_pv: number;
    }
  | { type: "traffic_stats"; domain: string; ip: string; timestamp: string }
  | { type: "traffic_aggregation" }
  | { type: "deployment_timeout_check" };

type UserPlanRouteMetadata = {
  entitlements: PlanEntitlements;
  planExpiresAt: Date | null;
};

export default {
  async queue(batch: MessageBatch<Message>, env: Env): Promise<void> {
    const bodies = batch.messages.map((message) => message.body);
    if (isStatsOnlyBatch(bodies)) {
      try {
        await handleStatsBatch(env, bodies);
        for (const message of batch.messages) {
          message.ack();
        }
      } catch (error) {
        console.error(error);
        for (const message of batch.messages) {
          message.retry();
        }
      }
      return;
    }

    for (const message of batch.messages) {
      try {
        await handleMessage(env, message.body);
        message.ack();
      } catch (error) {
        console.error(error);
        message.retry();
      }
    }
  },

  async scheduled(_event: ScheduledEvent, env: Env): Promise<void> {
    try {
      await processExpiredPlans(env);
      // 触发流量数据聚合
      await env.MAINTENANCE_QUEUE.send({ type: "traffic_aggregation" });
      // 触发部署超时检查
      await env.MAINTENANCE_QUEUE.send({ type: "deployment_timeout_check" });
    } catch (error) {
      console.error(error);
      throw error;
    }
  },
};

type StatsBatchMessage = Extract<Message, { type: "stats" | "html_traffic" | "traffic_stats" }>;

type StatsAggregate = {
  projectId: string;
  deploymentId?: string;
  date: string;
  htmlPv: number;
};

type TrafficAggregate = {
  domain: string;
  date: string;
  pv: number;
  ips: Set<string>;
};

export function isStatsOnlyBatch(messages: Message[]): messages is StatsBatchMessage[] {
  return messages.length > 0 && messages.every(isStatsBatchMessage);
}

function isStatsBatchMessage(message: Message): message is StatsBatchMessage {
  return (
    message.type === "stats" || message.type === "html_traffic" || message.type === "traffic_stats"
  );
}

async function processExpiredPlans(env: Env, now = new Date()) {
  const db = drizzle(env.DB);
  let totalProcessed = 0;

  while (true) {
    const expiredUsers = await db
      .select({
        id: users.id,
        planExpiresAt: users.planExpiresAt,
      })
      .from(users)
      .where(and(eq(users.plan, "pro"), lte(users.planExpiresAt, now)))
      .limit(PLAN_EXPIRY_BATCH_SIZE);

    if (expiredUsers.length === 0) {
      break;
    }

    const freeEntitlements = await getPlanEntitlements(env, "plan_free");
    let batchProcessed = 0;

    for (const expiredUser of expiredUsers) {
      try {
        const downgraded = await downgradeExpiredUser(env, expiredUser.id, now);
        if (!downgraded) {
          continue;
        }
        await downgradeExpiredProjectDomains(env, expiredUser.id);
        await clearPasswordAccessForUser(env, expiredUser.id);
        const affectedProjects = await syncUserProjectsAfterPlanExpiry(
          env,
          expiredUser.id,
          freeEntitlements,
        );
        await recordPlanExpiredEvent(
          env,
          expiredUser.id,
          expiredUser.planExpiresAt,
          now,
          affectedProjects,
        );
        batchProcessed += 1;
      } catch (error) {
        console.error(`Failed to process expired pro user: ${expiredUser.id}`, error);
      }
    }

    totalProcessed += batchProcessed;

    if (batchProcessed === 0 || expiredUsers.length < PLAN_EXPIRY_BATCH_SIZE) {
      break;
    }
  }

  await env.MAINTENANCE_QUEUE.send({ type: "stats_retention" });
  return { processed: totalProcessed };
}

async function downgradeExpiredUser(env: Env, userId: string, now: Date) {
  const result = await env.DB.prepare(
    `
      UPDATE users
      SET plan = 'free',
          plan_id = 'plan_free',
          plan_expires_at = NULL,
          updated_at = ?
      WHERE id = ?
        AND plan = 'pro'
        AND plan_expires_at IS NOT NULL
        AND plan_expires_at <= ?
    `,
  )
    .bind(now.getTime(), userId, now.getTime())
    .run();
  return (result.meta.changes ?? 0) > 0;
}

async function downgradeExpiredProjectDomains(env: Env, userId: string) {
  const db = drizzle(env.DB);
  await reclaimFreePlanDomainEntitlements(db, env.ROUTES, userId);
}

async function clearPasswordAccessForUser(env: Env, userId: string) {
  // 清除 D1
  await env.DB.prepare(
    "UPDATE projects SET password_enabled = 0, access_password = NULL, updated_at = ? WHERE user_id = ? AND password_enabled = 1",
  )
    .bind(Date.now(), userId)
    .run();

  // 清除所有项目 KV 路由中的密码字段（包括离线项目）
  const rows = await env.DB.prepare(
    "SELECT random_subdomain, custom_subdomain FROM projects WHERE user_id = ? AND deleted_at IS NULL",
  )
    .bind(userId)
    .all<{ random_subdomain: string; custom_subdomain: string | null }>();
  for (const row of rows.results ?? []) {
    const keys = [row.random_subdomain, row.custom_subdomain].filter(Boolean) as string[];
    await Promise.all(
      keys.map(async (key) => {
        const route = (await env.ROUTES.get(key, "json")) as Record<string, unknown> | null;
        if (route && (route.password_enabled || route.password)) {
          route.password_enabled = undefined;
          route.password = undefined;
          await env.ROUTES.put(key, JSON.stringify(route));
        }
      }),
    );
  }
}

async function syncUserProjectsAfterPlanExpiry(
  env: Env,
  userId: string,
  freeEntitlements: PlanEntitlements,
) {
  const db = drizzle(env.DB);
  const rows = await db
    .select({
      id: projects.id,
      currentDeploymentId: projects.currentDeploymentId,
      status: projects.status,
      isOnline: projects.isOnline,
    })
    .from(projects)
    .where(eq(projects.userId, userId));
  const activeProjects = rows.filter(
    (project) =>
      project.currentDeploymentId &&
      project.isOnline &&
      project.status !== "deleted" &&
      project.status !== "banned",
  );
  for (const project of activeProjects) {
    await env.MAINTENANCE_QUEUE.send({
      type: "route_sync",
      project_id: project.id,
      deployment_id: project.currentDeploymentId as string,
    });
    await enqueueDeploymentHistoryPrune(env, project.id, freeEntitlements.deploymentKeepCount);
  }
  return activeProjects.length;
}

async function recordPlanExpiredEvent(
  env: Env,
  userId: string,
  expiredAt: Date | null,
  processedAt: Date,
  affectedProjects: number,
) {
  await drizzle(env.DB)
    .insert(auditEvents)
    .values({
      id: createId("evt"),
      userId,
      projectId: null,
      eventType: "user.plan.expired",
      payloadJson: {
        old_plan: "pro",
        new_plan: "free",
        expired_at: expiredAt?.toISOString() ?? null,
        processed_at: processedAt.toISOString(),
        affected_projects_count: affectedProjects,
      },
      ip: null,
      userAgent: "maintenance-consumer",
      createdAt: processedAt,
    });
}

async function handleMessage(env: Env, message: Message) {
  if (message.type === "stats") {
    await upsertStats(env, message);
    return;
  }
  if (message.type === "html_traffic") {
    await upsertStats(env, message);
    await trackSiteTraffic(env, {
      domain: message.domain,
      ip: message.ip,
      timestamp: `${message.date}T00:00:00.000Z`,
      pv: message.html_pv,
    });
    return;
  }
  if (message.type === "stats_retention") {
    await pruneStats(env);
    return;
  }
  if (message.type === "asset_prune") {
    await pruneAssets(env, message.r2_prefix);
    return;
  }
  if (message.type === "traffic_stats") {
    await trackSiteTraffic(env, message);
    return;
  }
  if (message.type === "traffic_aggregation") {
    await aggregateTrafficData(env);
    return;
  }
  if (message.type === "deployment_timeout_check") {
    await checkDeploymentTimeouts(env);
    return;
  }
  if (message.type === "route_sync" || message.type === "route_check") {
    await syncRoute(
      env,
      message.project_id,
      message.deployment_id,
      message.type === "route_check",
      message.type === "route_check" ? message.attempt : undefined,
    );
  }
}

async function syncRoute(
  env: Env,
  projectId: string,
  deploymentId: string,
  check: boolean,
  routeCheckAttempt?: number,
) {
  const db = drizzle(env.DB);
  const [project] = await db.select().from(projects).where(eq(projects.id, projectId)).limit(1);
  const [deployment] = await db
    .select()
    .from(deployments)
    .where(and(eq(deployments.id, deploymentId), eq(deployments.projectId, projectId)))
    .limit(1);
  if (!project || !deployment?.r2Prefix) {
    return;
  }
  if (
    check &&
    isStaleRouteCheck(
      project.currentDeploymentId,
      deploymentId,
      project.routeStatus,
      deployment.status,
    )
  ) {
    return;
  }
  if (project.status === "banned" || project.status === "deleted") {
    await deleteProjectRoutes(env, project.id, project.randomSubdomain, project.customSubdomain);
    return;
  }
  if (!project.isOnline) {
    return;
  }
  const ownerPlan = await resolveUserPlanRouteMetadata(env, project.userId);
  const route: Record<string, unknown> = {
    project_id: projectId,
    deployment_id: deploymentId,
    r2_prefix: deployment.r2Prefix,
    plan: ownerPlan.entitlements.code,
    show_attribution_badge: ownerPlan.entitlements.showAttributionBadge,
    plan_expires_at: ownerPlan.planExpiresAt?.toISOString() ?? null,
    updated_at: new Date().toISOString(),
  };
  if (project.passwordEnabled && project.accessPassword) {
    route.password_enabled = true;
    route.password = project.accessPassword;
  }
  await syncProjectRoutes(env, project.id, project.randomSubdomain, project.customSubdomain, route);
  const url = `https://${project.customSubdomain ?? project.randomSubdomain}.${env.APP_BASE_DOMAIN}`;
  if (check && !(await probeUrl(url))) {
    const attempt = normalizeRouteCheckAttempt(routeCheckAttempt);
    await db
      .update(projects)
      .set({ routeStatus: "sync_failed", updatedAt: new Date() })
      .where(eq(projects.id, projectId));
    if (attempt < ROUTE_CHECK_MAX_ATTEMPTS) {
      await routeMaintenanceQueue(env).send(
        {
          type: "route_check",
          project_id: projectId,
          deployment_id: deploymentId,
          attempt: attempt + 1,
        },
        { delaySeconds: routeCheckDelaySeconds(attempt) },
      );
      return;
    }
    await db
      .update(deployments)
      .set({ status: "route_check_failed", updatedAt: new Date() })
      .where(eq(deployments.id, deploymentId));
    await cleanupSourceZip(env, deployment.sourceZipKey);
    return;
  }
  const now = new Date();
  await db
    .update(projects)
    .set({
      status: "active",
      routeStatus: "synced",
      previousDeploymentId:
        project.currentDeploymentId === deploymentId
          ? project.previousDeploymentId
          : project.currentDeploymentId,
      currentDeploymentId: deploymentId,
      updatedAt: now,
    })
    .where(eq(projects.id, projectId));
  await db
    .update(deployments)
    .set({
      status: "success",
      r2Bucket: deployment.r2Bucket ?? "vnext-assets",
      r2Prefix: deployment.r2Prefix,
      url,
      finishedAt: now,
      updatedAt: now,
    })
    .where(eq(deployments.id, deploymentId));
  await cleanupSourceZip(env, deployment.sourceZipKey);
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

async function deleteProjectRoutes(
  env: Env,
  projectId: string,
  randomSubdomain: string,
  customSubdomain: string | null,
) {
  const domains = await drizzle(env.DB)
    .select({ domain: customDomains.domain })
    .from(customDomains)
    .where(eq(customDomains.projectId, projectId));
  await Promise.all([
    env.ROUTES.delete(randomSubdomain),
    customSubdomain ? env.ROUTES.delete(customSubdomain) : Promise.resolve(),
    ...domains.map((domain) => env.ROUTES.delete(domain.domain)),
  ]);
}

async function enqueueDeploymentHistoryPrune(env: Env, projectId: string, keep: number) {
  const db = drizzle(env.DB);
  const keptRows = await db
    .select({ id: deployments.id })
    .from(deployments)
    .where(and(eq(deployments.projectId, projectId), eq(deployments.status, "success")))
    .orderBy(desc(deployments.createdAt))
    .limit(keep);
  const keepIds = keptRows.map((row) => row.id);
  const pruneWhere =
    keepIds.length > 0
      ? and(
          eq(deployments.projectId, projectId),
          ne(deployments.status, "pruned"),
          ne(deployments.status, "uploading"),
          ne(deployments.status, "pending"),
          ne(deployments.status, "validating"),
          ne(deployments.status, "deploying"),
          not(inArray(deployments.id, keepIds)),
        )
      : and(
          eq(deployments.projectId, projectId),
          ne(deployments.status, "pruned"),
          ne(deployments.status, "uploading"),
          ne(deployments.status, "pending"),
          ne(deployments.status, "validating"),
          ne(deployments.status, "deploying"),
        );
  const pruneRows = await db
    .select({ id: deployments.id, r2Prefix: deployments.r2Prefix })
    .from(deployments)
    .where(pruneWhere);
  if (pruneRows.length === 0) {
    return;
  }
  await db.update(deployments).set({ status: "pruned", updatedAt: new Date() }).where(pruneWhere);
  for (const deployment of pruneRows) {
    if (deployment.r2Prefix) {
      await assetMaintenanceQueue(env).send({
        type: "asset_prune",
        project_id: projectId,
        deployment_id: deployment.id,
        r2_prefix: deployment.r2Prefix,
      });
    }
  }
}

export function isStaleRouteCheck(
  currentDeploymentId: string | null,
  checkedDeploymentId: string,
  routeStatus?: string,
  deploymentStatus?: string,
) {
  if (routeStatus === "sync_failed" && deploymentStatus === "deploying") {
    return false;
  }
  return Boolean(currentDeploymentId && currentDeploymentId !== checkedDeploymentId);
}

function routeMaintenanceQueue(env: Env): Queue<Message> {
  return env.ROUTE_MAINTENANCE_QUEUE ?? env.MAINTENANCE_QUEUE;
}

function assetMaintenanceQueue(env: Env): Queue<Message> {
  return env.ASSET_MAINTENANCE_QUEUE ?? env.MAINTENANCE_QUEUE;
}

async function upsertStats(
  env: Env,
  message: Extract<Message, { type: "stats" | "html_traffic" }>,
) {
  await upsertStatsAggregate(env, {
    projectId: message.project_id,
    deploymentId: message.deployment_id,
    date: message.date,
    htmlPv: message.html_pv,
  });
  await pruneStats(env);
}

async function handleStatsBatch(env: Env, messages: StatsBatchMessage[]) {
  const stats = new Map<string, StatsAggregate>();
  const traffic = new Map<string, TrafficAggregate>();

  for (const message of messages) {
    if (message.type === "stats") {
      mergeStatsAggregate(stats, {
        projectId: message.project_id,
        deploymentId: message.deployment_id,
        date: message.date,
        htmlPv: message.html_pv,
      });
      continue;
    }
    if (message.type === "html_traffic") {
      mergeStatsAggregate(stats, {
        projectId: message.project_id,
        deploymentId: message.deployment_id,
        date: message.date,
        htmlPv: message.html_pv,
      });
      mergeTrafficAggregate(traffic, {
        domain: message.domain,
        date: message.date,
        pv: normalizeTrafficPv(message.html_pv),
        ips: new Set([message.ip]),
      });
      continue;
    }
    mergeTrafficAggregate(traffic, {
      domain: message.domain,
      date: new Date(message.timestamp).toISOString().slice(0, 10),
      pv: 1,
      ips: new Set([message.ip]),
    });
  }

  // Use batch operations to reduce D1 write count
  await batchUpsertStats(env, Array.from(stats.values()));
  await batchUpsertTraffic(env, Array.from(traffic.values()));
  if (stats.size > 0) {
    await pruneStats(env);
  }
}

export function mergeStatsAggregate(target: Map<string, StatsAggregate>, next: StatsAggregate) {
  const key = statsAggregateKey(next.projectId, next.date);
  const current = target.get(key);
  if (!current) {
    target.set(key, { ...next });
    return;
  }
  current.htmlPv += next.htmlPv;
  current.deploymentId ??= next.deploymentId;
}

export function mergeTrafficAggregate(
  target: Map<string, TrafficAggregate>,
  next: TrafficAggregate,
) {
  const key = trafficAggregateKey(next.domain, next.date);
  const current = target.get(key);
  if (!current) {
    target.set(key, { domain: next.domain, date: next.date, pv: next.pv, ips: new Set(next.ips) });
    return;
  }
  current.pv += next.pv;
  for (const ip of next.ips) {
    current.ips.add(ip);
  }
}

function statsAggregateKey(projectId: string, date: string) {
  return `${projectId}\n${date}`;
}

function trafficAggregateKey(domain: string, date: string) {
  return `${domain}\n${date}`;
}

async function upsertStatsAggregate(env: Env, aggregate: StatsAggregate) {
  const db = drizzle(env.DB);
  const id = `stats_${aggregate.projectId}_${aggregate.date}`;
  const now = new Date();
  await db
    .insert(dailyProjectStats)
    .values({
      id,
      projectId: aggregate.projectId,
      date: aggregate.date,
      htmlPv: Math.ceil(aggregate.htmlPv),
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: dailyProjectStats.id,
      set: {
        htmlPv: sql`${dailyProjectStats.htmlPv} + ${Math.ceil(aggregate.htmlPv)}`,
        updatedAt: now,
      },
    });
}

async function pruneStats(env: Env) {
  const db = drizzle(env.DB);
  const freeEntitlements = await getPlanEntitlements(env, "plan_free");
  const freeCutoff = statsRetentionCutoffDate(freeEntitlements.logsRetentionDays);
  const rows = await db
    .select({
      id: dailyProjectStats.id,
      date: dailyProjectStats.date,
      userId: users.id,
      userPlan: users.plan,
      userPlanExpiresAt: users.planExpiresAt,
      plan: plans,
    })
    .from(dailyProjectStats)
    .leftJoin(projects, eq(projects.id, dailyProjectStats.projectId))
    .leftJoin(users, eq(users.id, projects.userId))
    .leftJoin(plans, eq(plans.id, users.planId))
    .where(lt(dailyProjectStats.date, freeCutoff));
  const pruneIds = rows
    .filter((row) => {
      const plan = effectivePlan(row.userPlan, row.userPlanExpiresAt ?? null);
      const planId = plan === "free" ? "plan_free" : row.plan?.id;
      if (!planId) {
        return false;
      }
      const entitlements =
        planId === row.plan?.id
          ? entitlementsFromPlanConfig(planConfigFromRow(row.plan))
          : freeEntitlements;
      const cutoff = statsRetentionCutoffDate(entitlements.logsRetentionDays);
      return row.date < cutoff;
    })
    .map((row) => row.id);
  if (pruneIds.length === 0) {
    return;
  }
  await db.delete(dailyProjectStats).where(inArray(dailyProjectStats.id, pruneIds));
}

export function statsRetentionCutoffDate(days: number, now = new Date()) {
  return new Date(now.getTime() - days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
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
    throw new Error("Plan config not found.");
  }
  return {
    entitlements: await getPlanEntitlements(env, planId),
    planExpiresAt: row?.user?.planExpiresAt ?? null,
  };
}

async function getPlanEntitlements(env: Env, planId: string): Promise<PlanEntitlements> {
  return entitlementsFromPlanConfig(await getPlanConfig(env, planId));
}

async function getPlanConfig(env: Env, planId: string): Promise<PlanConfig> {
  const cache = await readPlansCache(env);
  const cachedPlan = cache?.plans.find((plan) => plan.id === planId);
  if (cachedPlan) {
    return cachedPlan;
  }
  const rows = await drizzle(env.DB).select().from(plans);
  if (rows.length === 0) {
    throw new Error("Plan config not found.");
  }
  const rebuilt: PlansConfigCache = {
    version: 1,
    updatedAt: new Date().toISOString(),
    plans: rows.map(planConfigFromRow),
  };
  await env.CONFIG.put(PLANS_CONFIG_KV_KEY, JSON.stringify(rebuilt));
  const plan = rebuilt.plans.find((item) => item.id === planId);
  if (!plan) {
    throw new Error("Plan config not found.");
  }
  return plan;
}

function planConfigFromRow(row: typeof plans.$inferSelect): PlanConfig {
  return {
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
  };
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

async function pruneAssets(env: Env, prefix: string) {
  let cursor: string | undefined;
  do {
    const listed = await env.ASSETS_BUCKET.list({ prefix, cursor });
    await Promise.all(listed.objects.map((object) => env.ASSETS_BUCKET.delete(object.key)));
    cursor = listed.truncated ? listed.cursor : undefined;
  } while (cursor);
}

async function probeUrl(url: string): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ROUTE_PROBE_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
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

function normalizeRouteCheckAttempt(attempt: number | undefined): number {
  if (typeof attempt === "number" && Number.isInteger(attempt) && attempt > 0) {
    return attempt;
  }
  return 1;
}

export function routeCheckDelaySeconds(attempt: number) {
  return ROUTE_CHECK_RETRY_DELAYS_SECONDS[
    Math.min(Math.max(attempt - 1, 0), ROUTE_CHECK_RETRY_DELAYS_SECONDS.length - 1)
  ];
}

async function trackSiteTraffic(
  env: Env,
  message: { domain: string; ip: string; timestamp: string; pv?: number },
) {
  const now = new Date(message.timestamp);
  const date = now.toISOString().slice(0, 10);
  await upsertTrafficAggregate(env, {
    domain: message.domain,
    date,
    pv: normalizeTrafficPv(message.pv),
    ips: new Set([message.ip]),
  });
}

async function upsertTrafficAggregate(env: Env, aggregate: TrafficAggregate) {
  const db = drizzle(env.DB);
  const now = new Date();
  const id = `traffic_${aggregate.domain}_${aggregate.date}`;
  const existing = await db
    .select({ uvBitmap: siteTraffic.uvBitmap })
    .from(siteTraffic)
    .where(eq(siteTraffic.id, id))
    .limit(1);
  const seedBitmap = existing[0]?.uvBitmap ?? "";
  const uvUpdate = addIpsToUvBitmap(seedBitmap, aggregate.ips);

  await db
    .insert(siteTraffic)
    .values({
      id,
      domain: aggregate.domain,
      date: aggregate.date,
      pv: aggregate.pv,
      uv: uvUpdate.added,
      uvBitmap: uvUpdate.bitmap,
      uvIps: [],
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: siteTraffic.id,
      set: {
        pv: sql`${siteTraffic.pv} + ${aggregate.pv}`,
        uv: sql`${siteTraffic.uv} + ${uvUpdate.added}`,
        uvBitmap: uvUpdate.bitmap,
        uvIps: [],
        updatedAt: now,
      },
    });
}

export function addIpsToUvBitmap(bitmap: string, ips: Set<string>) {
  let next = normalizeUvBitmap(bitmap);
  let added = 0;
  for (const ip of ips) {
    const bucket = hashUvIdentity(ip) % TRAFFIC_UV_BITMAP_BITS;
    if (!uvBitmapHas(next, bucket)) {
      next = uvBitmapSet(next, bucket);
      added += 1;
    }
  }
  return { bitmap: next, added };
}

function normalizeUvBitmap(bitmap: string) {
  return /^[0-9a-f]+$/i.test(bitmap) ? bitmap.toLowerCase() : "";
}

function uvBitmapHas(bitmap: string, bucket: number) {
  const nibbleIndex = bucket >> 2;
  const bit = bucket & 3;
  const value = Number.parseInt(bitmap[nibbleIndex] ?? "0", 16);
  return (value & (1 << bit)) !== 0;
}

function uvBitmapSet(bitmap: string, bucket: number) {
  const nibbleIndex = bucket >> 2;
  const bit = bucket & 3;
  const padded = bitmap.padEnd(nibbleIndex + 1, "0");
  const value = Number.parseInt(padded[nibbleIndex] ?? "0", 16) | (1 << bit);
  return `${padded.slice(0, nibbleIndex)}${value.toString(16)}${padded.slice(nibbleIndex + 1)}`;
}

function hashUvIdentity(value: string) {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function normalizeTrafficPv(value: number | undefined) {
  return Number.isFinite(value) && value && value > 0 ? Math.ceil(value) : 1;
}

async function aggregateTrafficData(env: Env) {
  const db = drizzle(env.DB);
  const now = new Date();

  // 删除 90 天前的流量数据
  const cutoffDate = new Date(now);
  cutoffDate.setDate(cutoffDate.getDate() - 90);
  const cutoffDateStr = cutoffDate.toISOString().slice(0, 10);

  await db.delete(siteTraffic).where(lt(siteTraffic.date, cutoffDateStr));
  console.log(`Traffic retention: deleted records before ${cutoffDateStr}`);
}

async function checkDeploymentTimeouts(env: Env) {
  const db = drizzle(env.DB);
  const now = new Date();

  // 超过 30 分钟未完成的部署视为超时
  const timeoutThreshold = new Date(now.getTime() - 30 * 60 * 1000);

  const staleDeployments = await db
    .select({
      id: deployments.id,
      projectId: deployments.projectId,
      status: deployments.status,
      createdAt: deployments.createdAt,
    })
    .from(deployments)
    .where(
      and(
        ne(deployments.status, "success"),
        ne(deployments.status, "failed"),
        ne(deployments.status, "pruned"),
        lt(deployments.createdAt, timeoutThreshold),
      ),
    )
    .limit(100);

  for (const deployment of staleDeployments) {
    try {
      console.log(`Marking stale deployment ${deployment.id} as failed (timeout)`);
      await db
        .update(deployments)
        .set({
          status: "failed",
          errorCode: "TIMEOUT",
          errorMessage: `Deployment timed out after 30 minutes (was in "${deployment.status}" status)`,
          updatedAt: now,
        })
        .where(eq(deployments.id, deployment.id));

      // 记录审计事件
      await db.insert(auditEvents).values({
        id: createId("evt"),
        userId: null,
        projectId: deployment.projectId,
        eventType: "deployment.timeout",
        payloadJson: {
          deployment_id: deployment.id,
          previous_status: deployment.status,
          timeout_minutes: 30,
        },
        ip: null,
        userAgent: "maintenance-consumer",
        createdAt: now,
      });
    } catch (error) {
      console.error(`Failed to mark deployment ${deployment.id} as timed out`, error);
    }
  }

  if (staleDeployments.length > 0) {
    console.log(
      `Deployment timeout check: marked ${staleDeployments.length} deployments as failed`,
    );
  }
}

// ============= BATCH OPTIMIZATION FUNCTIONS =============

/**
 * Batch upsert daily project stats - significantly reduces D1 writes.
 * For N aggregated stats, this performs 1 DB operation instead of N.
 */
async function batchUpsertStats(env: Env, aggregates: StatsAggregate[]) {
  if (aggregates.length === 0) return;

  const db = drizzle(env.DB);
  const now = new Date();

  const values = aggregates.map((aggregate) => ({
    id: `stats_${aggregate.projectId}_${aggregate.date}`,
    projectId: aggregate.projectId,
    date: aggregate.date,
    htmlPv: Math.ceil(aggregate.htmlPv),
    createdAt: now,
    updatedAt: now,
  }));

  // Single batch upsert - handles all conflicts in one operation
  await db
    .insert(dailyProjectStats)
    .values(values)
    .onConflictDoUpdate({
      target: dailyProjectStats.id,
      set: {
        htmlPv: sql`${dailyProjectStats.htmlPv} + excluded.html_pv`,
        updatedAt: now,
      },
    });
}

/**
 * Batch upsert site traffic - optimized version.
 * Reduces DB operations by batching reads and using efficient upserts.
 */
async function batchUpsertTraffic(env: Env, aggregates: TrafficAggregate[]) {
  if (aggregates.length === 0) return;

  const db = drizzle(env.DB);
  const now = new Date();

  // Step 1: Batch read all existing records in one query
  const ids = aggregates.map((a) => `traffic_${a.domain}_${a.date}`);
  const existingRecords = await db
    .select({
      id: siteTraffic.id,
      uvBitmap: siteTraffic.uvBitmap,
    })
    .from(siteTraffic)
    .where(inArray(siteTraffic.id, ids));

  const existingMap = new Map(existingRecords.map((r) => [r.id, r]));

  // Step 2: Prepare all values with calculated UV increments
  const insertValues = [];
  const updateOperations = [];

  for (const aggregate of aggregates) {
    const id = `traffic_${aggregate.domain}_${aggregate.date}`;
    const existing = existingMap.get(id);

    let uvUpdate: ReturnType<typeof addIpsToUvBitmap>;
    if (existing) {
      // Record exists - need to update with proper UV calculation
      const seedBitmap = existing.uvBitmap ?? "";
      uvUpdate = addIpsToUvBitmap(seedBitmap, aggregate.ips);

      updateOperations.push({
        id,
        pv: aggregate.pv,
        uvIncrement: uvUpdate.added,
        bitmap: uvUpdate.bitmap,
      });
    } else {
      // New record
      uvUpdate = addIpsToUvBitmap("", aggregate.ips);
      insertValues.push({
        id,
        domain: aggregate.domain,
        date: aggregate.date,
        pv: aggregate.pv,
        uv: uvUpdate.added,
        uvBitmap: uvUpdate.bitmap,
        uvIps: [],
        createdAt: now,
        updatedAt: now,
      });
    }
  }

  // Step 3: Batch insert new records
  if (insertValues.length > 0) {
    await db.insert(siteTraffic).values(insertValues);
  }

  // Step 4: Batch update existing records in parallel
  const updatePromises = updateOperations.map((op) =>
    db
      .update(siteTraffic)
      .set({
        pv: sql`${siteTraffic.pv} + ${op.pv}`,
        uv: sql`${siteTraffic.uv} + ${op.uvIncrement}`,
        uvBitmap: op.bitmap,
        uvIps: [],
        updatedAt: now,
      })
      .where(eq(siteTraffic.id, op.id)),
  );

  await Promise.all(updatePromises);
}

// ============= END BATCH OPTIMIZATION FUNCTIONS =============
