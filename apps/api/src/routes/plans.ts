import { Hono } from "hono";
import { jsonOk } from "../lib/http.js";
import { listPlanConfigs } from "../lib/plans.js";
import type { Env, Variables } from "../types.js";

export const planRoutes = new Hono<{ Bindings: Env; Variables: Variables }>();

planRoutes.get("/plans", async (c) => {
  return jsonOk(c, {
    items: (await listPlanConfigs(c.env)).map((plan) => ({
      id: plan.id,
      code: plan.code,
      name: plan.name,
      // description 字段已废弃，不再返回
      price_cents: plan.priceCents,
      yearly_price_cents: plan.yearlyPriceCents,
      original_price_cents: plan.originalPriceCents,
      original_yearly_price_cents: plan.originalYearlyPriceCents,
      // promo_price_cents 和 promo_yearly_price_cents 已废弃，不再返回
      // promo_price_cents: plan.promoPriceCents,
      // promo_yearly_price_cents: plan.promoYearlyPriceCents,
      promo_active: plan.promoActive,
      promo_ends_at: plan.promoEndsAt ? new Date(plan.promoEndsAt).toISOString() : null,
      // currency 已废弃，不再返回
      billing_period: plan.billingPeriod,
      project_limit: plan.projectLimit,
      deploys_per_day: plan.deploysPerDay,
      upload_max_bytes: plan.uploadMaxBytes,
      deployment_keep_count: plan.deploymentKeepCount,
      logs_retention_days: plan.logsRetentionDays,
      allow_rollback: plan.allowRollback,
      allow_custom_subdomain: plan.allowCustomSubdomain,
      allow_custom_domain: plan.allowCustomDomain,
      allow_password_access: plan.allowPasswordAccess,
      show_attribution_badge: plan.showAttributionBadge,
    })),
  });
});
