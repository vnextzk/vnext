import {
  PLANS_CONFIG_KV_KEY,
  type PlanConfig,
  type PlanEntitlements,
  type PlansConfigCache,
  VnextError,
  entitlementsFromPlanConfig,
} from "@vnext/shared";
import { plans, users } from "@vnext/shared/db/schema";
import { asc, eq } from "drizzle-orm";
import type { Env } from "../types.js";
import { createDb } from "./db.js";

type PlanRow = typeof plans.$inferSelect;

export function planConfigFromRow(row: PlanRow): PlanConfig {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    // description 和 currency 已废弃，不再映射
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

export function entitlementsFromPlanRow(row: PlanRow): PlanEntitlements {
  return entitlementsFromPlanConfig(planConfigFromRow(row));
}

export async function resolveUserEntitlements(env: Env, userId: string): Promise<PlanEntitlements> {
  const [user] = await createDb(env)
    .select({
      id: users.id,
      planId: users.planId,
      plan: users.plan,
      planExpiresAt: users.planExpiresAt,
    })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (!user) {
    throw new VnextError("NOT_FOUND", "User not found.");
  }
  const planId = user.planExpiresAt && user.planExpiresAt <= new Date() ? "plan_free" : user.planId;
  return getPlanEntitlements(env, planId);
}

export async function getPlanEntitlements(env: Env, planId: string): Promise<PlanEntitlements> {
  return entitlementsFromPlanConfig(await getPlanConfig(env, planId));
}

export async function getPlanConfig(env: Env, planId: string): Promise<PlanConfig> {
  const cache = await readPlansCache(env);
  const cachedPlan = cache?.plans.find((plan) => plan.id === planId);
  if (cachedPlan) {
    return cachedPlan;
  }

  const rebuilt = await rebuildPlansConfigCache(env);
  const plan = rebuilt.plans.find((item) => item.id === planId);
  if (!plan) {
    throw new VnextError("INTERNAL_ERROR", "Plan config not found.");
  }
  return plan;
}

export async function listPlanConfigs(env: Env): Promise<PlanConfig[]> {
  const cache = await readPlansCache(env);
  if (cache) {
    return cache.plans;
  }
  return (await rebuildPlansConfigCache(env)).plans;
}

export async function listPlanRows(env: Env): Promise<PlanRow[]> {
  return createDb(env).select().from(plans).orderBy(asc(plans.sortOrder), asc(plans.id));
}

export async function rebuildPlansConfigCache(env: Env): Promise<PlansConfigCache> {
  const rows = await listPlanRows(env);
  if (rows.length === 0) {
    throw new VnextError("INTERNAL_ERROR", "Plan config not found.");
  }
  const cache: PlansConfigCache = {
    version: 1,
    updatedAt: new Date().toISOString(),
    plans: rows.map(planConfigFromRow),
  };
  await env.CONFIG.put(PLANS_CONFIG_KV_KEY, JSON.stringify(cache));
  return cache;
}

async function readPlansCache(env: Env): Promise<PlansConfigCache | null> {
  const raw = await env.CONFIG.get(PLANS_CONFIG_KV_KEY);
  if (!raw) {
    return null;
  }
  try {
    const parsed = JSON.parse(raw) as PlansConfigCache;
    if (parsed.version !== 1 || !Array.isArray(parsed.plans)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}
