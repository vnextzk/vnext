export type Plan = "free" | "pro";

export const PLANS_CONFIG_KV_KEY = "plans_config:v1";

export type PlanEntitlements = {
  id: string;
  code: Plan;
  name: string;
  projectLimit: number;
  deploysPerDay: number;
  uploadMaxBytes: number;
  deploymentKeepCount: number;
  logsRetentionDays: number;
  allowRollback: boolean;
  allowCustomSubdomain: boolean;
  allowCustomDomain: boolean;
  allowPasswordAccess: boolean;
  showAttributionBadge: boolean;
};

export type PlanConfig = {
  id: string;
  code: string;
  name: string;
  // description, currency, promoPriceCents, promoYearlyPriceCents 字段已废弃
  priceCents: number;
  yearlyPriceCents: number;
  originalPriceCents: number;
  originalYearlyPriceCents: number;
  // promoPriceCents: number;
  // promoYearlyPriceCents: number;
  promoActive: boolean;
  promoEndsAt: Date | string | null;
  currency: string;
  billingPeriod: string;
  projectLimit: number;
  deploysPerDay: number;
  uploadMaxBytes: number;
  deploymentKeepCount: number;
  logsRetentionDays: number;
  allowRollback: boolean;
  allowCustomSubdomain: boolean;
  allowCustomDomain: boolean;
  allowPasswordAccess: boolean;
  showAttributionBadge: boolean;
};

export type PlansConfigCache = {
  version: 1;
  updatedAt: string;
  plans: PlanConfig[];
};

export function effectivePlan(
  plan: string | null | undefined,
  planExpiresAt: Date | null | undefined,
  now = new Date(),
): Plan {
  if (plan !== "pro") {
    return "free";
  }
  if (planExpiresAt && planExpiresAt <= now) {
    return "free";
  }
  return "pro";
}

export function entitlementsFromPlanConfig(plan: PlanConfig): PlanEntitlements {
  return {
    id: plan.id,
    code: plan.code === "pro" ? "pro" : "free",
    name: plan.name,
    projectLimit: plan.projectLimit,
    deploysPerDay: plan.deploysPerDay,
    uploadMaxBytes: plan.uploadMaxBytes,
    deploymentKeepCount: plan.deploymentKeepCount,
    logsRetentionDays: plan.logsRetentionDays,
    allowRollback: plan.allowRollback,
    allowCustomSubdomain: plan.allowCustomSubdomain,
    allowCustomDomain: plan.allowCustomDomain,
    allowPasswordAccess: plan.allowPasswordAccess,
    showAttributionBadge: plan.showAttributionBadge,
  };
}
