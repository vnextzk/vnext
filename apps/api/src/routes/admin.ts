import { VnextError, createId, createSessionToken } from "@vnext/shared";
import {
  adminAuditLogs,
  adminSessions,
  adminUsers,
  aiModels,
  announcementReads,
  announcements,
  customDomains,
  dailyProjectStats,
  deploymentMetrics,
  deployments,
  messageRecipients,
  messageTemplates,
  messages,
  metricSnapshots,
  oauthAccounts,
  orders,
  paymentEvents,
  planEntitlementEvents,
  plans,
  projects,
  redeemCodeUses,
  redeemCodes,
  sessions,
  siteTraffic,
  systemSettings,
  users,
} from "@vnext/shared/db/schema";
import {
  and,
  asc,
  count,
  desc,
  eq,
  gt,
  gte,
  inArray,
  isNull,
  like,
  lte,
  ne,
  or,
  sql,
  sum,
} from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { hashPassword, sha256Hex, verifyPassword } from "../lib/crypto.js";
import { createDb } from "../lib/db.js";
import { isUniqueConstraintError } from "../lib/errors.js";
import {
  type AppContext,
  type AppMiddleware,
  clearCookie,
  clientIp,
  jsonOk,
  readSignedCookie,
  writeSignedCookie,
} from "../lib/http.js";
import {
  parseVariables,
  renderMessageTemplate,
  requireUserIds,
  sendAdminMessage,
  sendTemplateMessage,
} from "../lib/messages.js";
import {
  type PaymentChannelConfig,
  listPaymentChannels,
  updatePaymentChannel,
} from "../lib/payment-channels.js";
import { listPlanRows, rebuildPlansConfigCache } from "../lib/plans.js";
import { routeMaintenanceQueue } from "../lib/queues.js";
import { applyPlanChangeSideEffects, enqueueUserRouteSync } from "../lib/route-sync.js";
import { jsonValidator } from "../lib/validation.js";
import type { Env, Variables } from "../types.js";
import {
  deleteProjectRoutes,
  deleteProjectsForUser,
  reclaimFreePlanDomainEntitlements,
  reclaimFreePlanDomainEntitlementsWithRouteSync,
  restoreProPlanDomainEntitlements,
} from "./projects.js";

const ADMIN_COOKIE_NAME = "vnext_admin_session";
const ADMIN_SESSION_DAYS = 7;
const ROOT_ADMIN_ID = "adm_root";
const MAX_PAGE_SIZE = 100;
const MAINTENANCE_SETTING_KEY = "system.maintenance";
const RATE_LIMITS_SETTING_KEY = "system.rate_limits";
const REGISTRATION_SETTING_KEY = "system.registration";
const DEPLOY_LIMITS_SETTING_KEY = "deploy.limits";
const DISCORD_INVITE_SETTING_KEY = "web.discord_invite";
const QQ_GROUP_SETTING_KEY = "web.qq_group";
const AI_MODELS_SETTING_KEY = "system.ai_models";
const CONSOLE_STATS_SNAPSHOT_SCOPE = "admin";
const CONSOLE_STATS_SNAPSHOT_KEY = "admin.console_stats.snapshot";
const CONSOLE_STATS_SNAPSHOT_TTL_MS = 60_000;
const DEPLOY_LIMITS_SETTING_DESCRIPTION =
  "Static deployment artifact validation limits. Managed by admin console.";

const DEFAULT_MAINTENANCE_SETTINGS = {
  enabled: false,
  retry_after_seconds: 300,
};

const DEFAULT_RATE_LIMIT_SETTINGS = {
  register_per_minute: 5,
  login_per_minute: 10,
  email_code_per_minute: 5,
  email_code_per_day: 5,
  email_code_validity_minutes: 5,
  deploy_per_minute: 10,
  order_payment_timeout_minutes: 15,
};

const DEFAULT_REGISTRATION_SETTINGS = {
  enabled: true,
};

const DEFAULT_DISCORD_INVITE_SETTINGS = { url: null };
const DEFAULT_QQ_GROUP_SETTINGS = { url: null };

const adminLoginSchema = z.object({
  username: z.string().min(1),
  password: z.string().min(1),
});

const updatePlanSchema = z.object({
  plan: z.enum(["free", "pro"]),
  planExpiresAt: z.string().datetime().nullable().optional(),
  notify_user: z.boolean().optional(),
  message_variables: z.record(z.unknown()).optional(),
});

const updatePlanConfigSchema = z
  .object({
    // name 字段已移除，套餐名称固定为 Free、Pro，不可修改
    // description 字段已废弃
    price_cents: z.number().int().min(0).optional(),
    yearly_price_cents: z.number().int().min(0).optional(),
    original_price_cents: z.number().int().min(0).optional(),
    original_yearly_price_cents: z.number().int().min(0).optional(),
    promo_price_cents: z.number().int().min(0).nullable().optional(),
    promo_yearly_price_cents: z.number().int().min(0).nullable().optional(),
    promo_active: z.boolean().optional(),
    promo_ends_at: z.string().datetime().nullable().optional(),
    currency: z.string().min(3).max(8).optional(),
    billing_period: z.enum(["none", "monthly", "yearly"]).optional(),
    project_limit: z.number().int().positive().optional(),
    deploys_per_day: z.number().int().positive().optional(),
    upload_max_bytes: z.number().int().positive().optional(),
    deployment_keep_count: z.number().int().positive().optional(),
    logs_retention_days: z.number().int().positive().optional(),
    allow_rollback: z.boolean().optional(),
    allow_custom_subdomain: z.boolean().optional(),
    allow_custom_domain: z.boolean().optional(),
    allow_password_access: z.boolean().optional(),
    show_attribution_badge: z.boolean().optional(),
    sort_order: z.number().int().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one field is required.",
  });

const updateStatusSchema = z.object({
  status: z.enum(["active", "disabled", "banned"]),
});

const banProjectSchema = z.object({
  reason: z.string().min(1).max(200),
});

const adminDeleteProjectSchema = z.object({
  notify_user: z.boolean().optional(),
  message_variables: z.record(z.unknown()).optional(),
});

const emptyAdminDeleteProjectInput: z.infer<typeof adminDeleteProjectSchema> = {};

const paymentProviderSchema = z.enum(["creem", "zpay"]);
const updatePaymentChannelSchema = z.object({
  name: z.string().min(1).max(64).optional(),
  enabled: z.boolean().optional(),
  is_default: z.boolean().optional(),
  sort_order: z.number().int().optional(),
  config: z
    .object({
      environment: z.enum(["test", "production"]).optional(),
      api_key: z.string().optional(),
      product_id: z.string().optional(),
      product_id_monthly: z.string().optional(),
      product_id_yearly: z.string().optional(),
      webhook_secret: z.string().optional(),
      success_path: z.string().optional(),
      cancel_path: z.string().optional(),
      api_url: z.string().optional(),
      pid: z.string().optional(),
      key: z.string().optional(),
      usd_cny_rate: z.number().positive().optional(),
    })
    .optional(),
});

const messageTypeSchema = z.enum(["admin", "system"]);
const templateTypeSchema = z.enum(["plan_change", "project_delete"]);
const messageLevelSchema = z.enum(["info", "warning"]);
const messageTemplateStatusSchema = z.enum(["active", "disabled"]);
const messageTemplateLocaleSchema = z.enum(["zh-CN", "en", "zh-TW", "ja", "ko"]);
const MESSAGE_TEMPLATE_LOCALES = ["zh-CN", "en", "zh-TW", "ja", "ko"] as const;
type MessageTemplateLocale = (typeof MESSAGE_TEMPLATE_LOCALES)[number];
const localizedTextSchema = z.object({
  "zh-CN": z.string().min(1).max(500),
  en: z.string().min(1).max(500),
  "zh-TW": z.string().min(1).max(500),
  ja: z.string().min(1).max(500),
  ko: z.string().min(1).max(500),
});

const messageTemplateSchema = z.object({
  code: z
    .string()
    .min(2)
    .max(80)
    .regex(/^[a-z0-9_]+$/)
    .optional(),
  name: z.string().min(1).max(80),
  type: templateTypeSchema.default("plan_change"),
  level: messageLevelSchema.default("info"),
  title_template: localizedTextSchema,
  content_template: localizedTextSchema,
  variables: z
    .array(
      z
        .string()
        .min(1)
        .max(50)
        .regex(/^[a-zA-Z0-9_]+$/),
    )
    .optional(),
  status: messageTemplateStatusSchema.default("active"),
});

const updateMessageTemplateSchema = z
  .object({
    name: z.string().min(1).max(80).optional(),
    type: templateTypeSchema.optional(),
    level: messageLevelSchema.optional(),
    title_template: localizedTextSchema.optional(),
    content_template: localizedTextSchema.optional(),
    variables: z
      .array(
        z
          .string()
          .min(1)
          .max(50)
          .regex(/^[a-zA-Z0-9_]+$/),
      )
      .optional(),
    status: messageTemplateStatusSchema.optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: "At least one field is required." });

const updateMessageTemplateStatusSchema = z.object({
  status: messageTemplateStatusSchema,
});

const renderMessageTemplateSchema = z.object({
  variables: z.record(z.unknown()).default({}),
});

const localizeMessageTemplateSchema = z.object({
  source_title: z.string().min(1).max(300),
  source_content: z.string().min(1).max(800),
  target_locales: z.array(messageTemplateLocaleSchema).default([...MESSAGE_TEMPLATE_LOCALES]),
  variables: z
    .array(
      z
        .string()
        .min(1)
        .max(50)
        .regex(/^[a-zA-Z0-9_]+$/),
    )
    .default([]),
});

const localizeAnnouncementSchema = z
  .object({
    source_title: z.string().min(1).max(80),
    source_content: z.string().min(1).max(500),
    target_locales: z.array(messageTemplateLocaleSchema).default([...MESSAGE_TEMPLATE_LOCALES]),
  })
  .refine((value) => value.target_locales.includes("zh-CN"), {
    message: "target_locales must include zh-CN.",
  });

const createAdminMessageSchema = z
  .object({
    target_type: z.enum(["all", "user"]).default("user"),
    user_ids: z.array(z.string().min(1)).max(100).default([]),
    title: localizedTextSchema.optional(),
    content: localizedTextSchema.optional(),
    type: messageTypeSchema.default("admin"),
    level: messageLevelSchema.default("info"),
    template_id: z.string().min(1).optional(),
    variables: z.record(z.unknown()).optional(),
  })
  .refine((value) => value.template_id || (value.title?.["zh-CN"] && value.content?.["zh-CN"]), {
    message: "Either template_id or title/content is required.",
  })
  .refine((value) => value.target_type === "all" || value.user_ids.length > 0, {
    message: "User recipients are required for user-level messages.",
  });

const createRedeemCodeSchema = z.object({
  plan: z.enum(["pro"]),
  duration_days: z.number().int().positive().max(3650),
  max_uses: z.number().int().positive().max(10000).default(1),
  quantity: z.number().int().positive().max(100).default(1),
});

const updateRedeemCodeStatusSchema = z.object({
  status: z.enum(["active", "disabled"]),
});

const updateRedeemCodeSchema = z
  .object({
    duration_days: z.number().int().positive().max(3650).optional(),
    max_uses: z.number().int().positive().max(10000).optional(),
  })
  .refine((value) => value.duration_days !== undefined || value.max_uses !== undefined, {
    message: "At least one field is required.",
  });

const bulkRedeemCodeActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("status"),
    ids: z.array(z.string().min(1)).min(1).max(200),
    status: z.enum(["active", "disabled"]),
  }),
  z.object({
    action: z.literal("delete"),
    ids: z.array(z.string().min(1)).min(1).max(200),
  }),
]);

const maintenanceSchema = z.object({
  enabled: z.boolean(),
  retry_after_seconds: z.number().int().positive().max(86_400).default(300),
});

const rateLimitSchema = z.object({
  register_per_minute: z.number().int().positive().max(1000),
  login_per_minute: z.number().int().positive().max(1000),
  email_code_per_minute: z.number().int().positive().max(1000),
  email_code_per_day: z.number().int().positive().max(10000),
  email_code_validity_minutes: z.number().int().positive().max(60),
  deploy_per_minute: z.number().int().positive().max(1000),
  order_payment_timeout_minutes: z.number().int().positive().max(120),
});

const deployLimitsSchema = z.object({
  unpacked_max_bytes: z.number().int().positive(),
  max_file_count: z.number().int().positive(),
  max_single_file_bytes: z.number().int().positive(),
});

const registrationSchema = z.object({
  enabled: z.boolean(),
});

const discordInviteSchema = z.object({
  url: z.string().url().max(2048).nullable().optional(),
});

const communityEntrySchema = z.object({
  discord_invite_url: z.string().url().max(2048).nullable().optional(),
  qq_group_url: z.string().url().max(2048).nullable().optional(),
});

const announcementSchema = z.object({
  title: localizedTextSchema,
  content: localizedTextSchema,
  level: z.enum(["info", "warning", "critical"]).default("info"),
  status: z.enum(["draft", "published", "archived"]).default("draft"),
});

const updateAnnouncementSchema = z
  .object({
    title: localizedTextSchema.optional(),
    content: localizedTextSchema.optional(),
    level: z.enum(["info", "warning", "critical"]).optional(),
    status: z.enum(["draft", "published", "archived"]).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: "At least one field is required." });

const updateAnnouncementStatusSchema = z.object({
  status: z.enum(["draft", "published", "archived"]),
});

export const adminRoutes = new Hono<{ Bindings: Env; Variables: Variables }>();

const requireAdmin: AppMiddleware = async (c, next) => {
  const admin = await authenticateAdmin(c);
  c.set("admin", admin);
  await next();
};

function toAdminUserResponse<
  T extends {
    passwordHash: string | null;
    oauthProviders: string | null;
    lastActiveAt?: Date | number | string | null;
  },
>(row: T) {
  const { passwordHash, oauthProviders, lastActiveAt, ...user } = row;
  return {
    ...user,
    lastActiveAt: normalizeDateValue(lastActiveAt),
    registrationMethod: inferRegistrationMethod(passwordHash, oauthProviders),
  };
}

function normalizeDateValue(value: Date | number | string | null | undefined) {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "number") return new Date(value).toISOString();
  return value;
}

function inferRegistrationMethod(passwordHash: string | null, oauthProviders: string | null) {
  if (passwordHash) {
    return "email";
  }
  const providers = new Set((oauthProviders ?? "").split(",").filter(Boolean));
  if (providers.has("google")) {
    return "google";
  }
  if (providers.has("github")) {
    return "github";
  }
  return "email";
}

adminRoutes.post("/login", jsonValidator(adminLoginSchema), async (c) => {
  const input = c.req.valid("json");
  const db = createDb(c.env);
  const [admin] = await db
    .select()
    .from(adminUsers)
    .where(eq(adminUsers.username, input.username))
    .limit(1);
  if (!admin || admin.status !== "active") {
    throw new VnextError("LOGIN_FAILED", "Invalid username or password.");
  }
  if (!(await verifyPassword(admin.passwordHash, input.password))) {
    throw new VnextError("LOGIN_FAILED", "Invalid username or password.");
  }

  const expiresAt = await createAdminSession(c, admin.id);
  await audit(c, admin.id, "admin.login", "admin", admin.id, {});

  // 读取或创建 gateway bypass token
  let bypassToken = await c.env.CONFIG.get("admin_bypass_token");
  if (!bypassToken) {
    bypassToken = crypto.randomUUID().replace(/-/g, "");
    await c.env.CONFIG.put("admin_bypass_token", bypassToken);
  }

  return jsonOk(c, {
    admin: { id: admin.id, username: admin.username, status: admin.status },
    expires_at: expiresAt.toISOString(),
    bypass_token: bypassToken,
  });
});

adminRoutes.post("/logout", async (c) => {
  const token = await readSignedCookie(c, ADMIN_COOKIE_NAME);
  if (token) {
    await createDb(c.env)
      .update(adminSessions)
      .set({ revokedAt: new Date() })
      .where(eq(adminSessions.sessionHash, await sha256Hex(token)));
  }
  clearCookie(c, ADMIN_COOKIE_NAME);
  return jsonOk(c, {});
});

adminRoutes.use("*", requireAdmin);

adminRoutes.get("/me", async (c) => {
  const bypassToken = await c.env.CONFIG.get("admin_bypass_token");
  return jsonOk(c, { admin: c.get("admin"), bypass_token: bypassToken ?? null });
});

adminRoutes.get("/dashboard/stats", async (c) => {
  const db = createDb(c.env);
  const today = new Date().toISOString().slice(0, 10);
  const [{ totalUsers }] = await db.select({ totalUsers: count() }).from(users);
  const [{ totalProjects }] = await db
    .select({ totalProjects: count() })
    .from(projects)
    .where(isNull(projects.deletedAt));
  const [{ totalDeployments }] = await db.select({ totalDeployments: count() }).from(deployments);
  const [{ todayPv }] = await db
    .select({ todayPv: sum(dailyProjectStats.htmlPv) })
    .from(dailyProjectStats)
    .where(eq(dailyProjectStats.date, today));
  const maintenance = await readMaintenanceSetting(c);
  return jsonOk(c, {
    totalUsers,
    totalProjects,
    totalDeployments,
    todayPv: todayPv ?? 0,
    maintenanceEnabled: maintenance.enabled,
  });
});

adminRoutes.get("/console/stats", async (c) => {
  const db = createDb(c.env);
  const now = new Date();
  const today = now.toISOString().slice(0, 10);

  // 缓存键（按日期缓存，因为大部分数据是按天统计）
  const CACHE_KEY = `console_stats_cache_${today}`;
  const CACHE_TTL = 5 * 60 * 1000; // 5 分钟缓存

  // 检查缓存
  try {
    const snapshot = await readConsoleStatsSnapshot(c, now);
    if (snapshot) {
      return jsonOk(c, snapshot);
    }
    const cached = await c.env.CONFIG.get(CACHE_KEY, "json");
    if (cached && typeof cached === "object" && "data" in cached && "timestamp" in cached) {
      const cacheAge = now.getTime() - (cached.timestamp as number);
      if (cacheAge < CACHE_TTL) {
        return jsonOk(c, cached.data);
      }
    }
  } catch {
    // 缓存读取失败，继续计算
  }

  function resolveTrafficUv(row: { uv?: number | null }) {
    return row.uv && row.uv > 0 ? row.uv : 0;
  }

  function aggregateUv(rows: Array<{ uv?: number | null }>) {
    return rows.reduce((total, row) => total + resolveTrafficUv(row), 0);
  }

  // 1. 核心指标卡片
  const [{ totalUsers }] = await db.select({ totalUsers: count() }).from(users);
  const [{ totalProUsers }] = await db
    .select({ totalProUsers: count() })
    .from(users)
    .where(eq(users.plan, "pro"));

  const todayStart = new Date(now);
  todayStart.setHours(0, 0, 0, 0);
  const [{ todayNewUsers }] = await db
    .select({ todayNewUsers: count() })
    .from(users)
    .where(gte(users.createdAt, todayStart));

  const [{ todayConvertedUsers }] = await db
    .select({ todayConvertedUsers: count() })
    .from(planEntitlementEvents)
    .where(
      and(
        gte(planEntitlementEvents.createdAt, todayStart),
        like(planEntitlementEvents.eventType, "%upgrade%"),
      ),
    );

  // 2. 托管应用 PV/UV
  const [{ todayHostPv }] = await db
    .select({ todayHostPv: sum(dailyProjectStats.htmlPv) })
    .from(dailyProjectStats)
    .where(eq(dailyProjectStats.date, today));
  const todayHostTrafficRows = await db
    .select({ uv: siteTraffic.uv })
    .from(siteTraffic)
    .where(and(eq(siteTraffic.date, today), ne(siteTraffic.domain, "vnext.cc")));
  const todayHostUv = aggregateUv(todayHostTrafficRows);

  // 3. 官网 PV/UV
  const [todaySiteTraffic] = await db
    .select()
    .from(siteTraffic)
    .where(and(eq(siteTraffic.domain, "vnext.cc"), eq(siteTraffic.date, today)))
    .limit(1);
  const todaySitePv = todaySiteTraffic?.pv ?? 0;
  const todaySiteUv = todaySiteTraffic ? resolveTrafficUv({ uv: todaySiteTraffic.uv }) : 0;

  // 4. 套餐分布
  const [{ freeUsers }] = await db
    .select({ freeUsers: count() })
    .from(users)
    .where(eq(users.plan, "free"));
  const [{ proUsers }] = await db
    .select({ proUsers: count() })
    .from(users)
    .where(eq(users.plan, "pro"));

  // 5. 用户增长趋势（近 30 天）
  const thirtyDaysAgo = new Date(now);
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
  const userGrowthTrend = await db
    .select({
      date: sql<string>`date(${users.createdAt} / 1000, 'unixepoch')`,
      count: count(),
    })
    .from(users)
    .where(gte(users.createdAt, thirtyDaysAgo))
    .groupBy(sql`date(${users.createdAt} / 1000, 'unixepoch')`)
    .orderBy(sql`date(${users.createdAt} / 1000, 'unixepoch')`);

  // 6. 付费用户增长趋势（近 30 天）
  const proUserGrowthTrend = await db
    .select({
      date: sql<string>`date(${planEntitlementEvents.createdAt} / 1000, 'unixepoch')`,
      count: count(),
    })
    .from(planEntitlementEvents)
    .where(
      and(
        gte(planEntitlementEvents.createdAt, thirtyDaysAgo),
        like(planEntitlementEvents.eventType, "%upgrade%"),
      ),
    )
    .groupBy(sql`date(${planEntitlementEvents.createdAt} / 1000, 'unixepoch')`)
    .orderBy(sql`date(${planEntitlementEvents.createdAt} / 1000, 'unixepoch')`);

  // 7. 官网流量趋势（近 30 天）
  const siteTrafficTrend = await db
    .select()
    .from(siteTraffic)
    .where(
      and(
        eq(siteTraffic.domain, "vnext.cc"),
        gte(siteTraffic.date, thirtyDaysAgo.toISOString().slice(0, 10)),
      ),
    )
    .orderBy(siteTraffic.date);

  // 8. 托管应用流量趋势（近 30 天）
  const hostTrafficTrend = await db
    .select({
      date: dailyProjectStats.date,
      pv: sum(dailyProjectStats.htmlPv),
    })
    .from(dailyProjectStats)
    .where(gte(dailyProjectStats.date, thirtyDaysAgo.toISOString().slice(0, 10)))
    .groupBy(dailyProjectStats.date)
    .orderBy(dailyProjectStats.date);
  const hostTrafficUvRows = await db
    .select({
      date: siteTraffic.date,
      uv: siteTraffic.uv,
    })
    .from(siteTraffic)
    .where(
      and(
        ne(siteTraffic.domain, "vnext.cc"),
        gte(siteTraffic.date, thirtyDaysAgo.toISOString().slice(0, 10)),
      ),
    );
  const hostTrafficUvByDate = new Map<string, Array<{ uv?: number | null }>>();
  for (const row of hostTrafficUvRows) {
    const rows = hostTrafficUvByDate.get(row.date) ?? [];
    rows.push(row);
    hostTrafficUvByDate.set(row.date, rows);
  }

  // 9. 转化漏斗
  const [{ registered }] = await db.select({ registered: count() }).from(users);
  const [{ hasDeployment }] = await db
    .select({ hasDeployment: count() })
    .from(sql`(SELECT DISTINCT user_id FROM deployments) as active_users`);
  const paidUsers = totalProUsers;

  // 10. 最近部署
  const recentDeployments = await db
    .select({
      id: deployments.id,
      projectId: deployments.projectId,
      status: deployments.status,
      createdAt: deployments.createdAt,
      projectName: projects.name,
    })
    .from(deployments)
    .leftJoin(projects, eq(deployments.projectId, projects.id))
    .orderBy(desc(deployments.createdAt))
    .limit(10);

  // 组装返回数据
  const statsData = {
    // 核心指标
    totalUsers,
    todayNewUsers,
    totalProUsers,
    todayConvertedUsers,
    todaySitePv,
    todaySiteUv,
    todayHostPv: todayHostPv ?? 0,
    todayHostUv: todayHostUv ?? 0,

    // 套餐分布
    planDistribution: {
      free: freeUsers,
      pro: proUsers,
    },

    // 趋势数据
    userGrowthTrend,
    proUserGrowthTrend,
    siteTrafficTrend: siteTrafficTrend.map((item) => ({
      date: item.date,
      pv: item.pv,
      uv: resolveTrafficUv({ uv: item.uv }),
    })),
    hostTrafficTrend: hostTrafficTrend.map((item) => ({
      date: item.date,
      pv: item.pv,
      uv: aggregateUv(hostTrafficUvByDate.get(item.date) ?? []),
    })),

    // 转化漏斗
    conversionFunnel: {
      registered,
      hasDeployment,
      paidUsers,
    },

    // 最近部署
    recentDeployments,
  };

  // 写入缓存（异步，不阻塞响应）
  c.executionCtx.waitUntil(
    Promise.all([
      c.env.CONFIG.put(
        CACHE_KEY,
        JSON.stringify({ data: statsData, timestamp: now.getTime() }),
        { expirationTtl: 600 }, // 10 分钟后过期
      ),
      writeConsoleStatsSnapshot(c, statsData, now),
    ]).catch((err) => console.warn("Failed to cache console stats", err)),
  );

  return jsonOk(c, statsData);
});

const consoleStatsSnapshotSchema = z.object({
  data: z.record(z.unknown()),
  timestamp: z.number(),
});

async function readConsoleStatsSnapshot(c: AppContext, now: Date) {
  const [row] = await createDb(c.env)
    .select({ valueJson: metricSnapshots.valueJson, expiresAt: metricSnapshots.expiresAt })
    .from(metricSnapshots)
    .where(
      and(
        eq(metricSnapshots.scope, CONSOLE_STATS_SNAPSHOT_SCOPE),
        eq(metricSnapshots.key, CONSOLE_STATS_SNAPSHOT_KEY),
      ),
    )
    .limit(1);
  const parsed = consoleStatsSnapshotSchema.safeParse(row?.valueJson);
  if (!parsed.success) {
    return null;
  }
  if (row?.expiresAt && now.getTime() > row.expiresAt.getTime()) {
    return null;
  }
  if (now.getTime() - parsed.data.timestamp > CONSOLE_STATS_SNAPSHOT_TTL_MS) {
    return null;
  }
  return parsed.data.data;
}

async function writeConsoleStatsSnapshot(c: AppContext, data: unknown, now: Date) {
  const expiresAt = new Date(now.getTime() + CONSOLE_STATS_SNAPSHOT_TTL_MS);
  await createDb(c.env)
    .insert(metricSnapshots)
    .values({
      scope: CONSOLE_STATS_SNAPSHOT_SCOPE,
      key: CONSOLE_STATS_SNAPSHOT_KEY,
      valueJson: { data, timestamp: now.getTime() },
      computedAt: now,
      expiresAt,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: [metricSnapshots.scope, metricSnapshots.key],
      set: {
        valueJson: { data, timestamp: now.getTime() },
        computedAt: now,
        expiresAt,
        updatedAt: now,
      },
    });
}

async function authenticateAdmin(c: AppContext) {
  const sessionAdmin = await authenticateAdminSession(c);
  if (sessionAdmin) {
    return sessionAdmin;
  }
  throw new VnextError("ADMIN_REQUIRED", "Admin session required.");
}

async function authenticateAdminSession(c: AppContext) {
  const token = await readSignedCookie(c, ADMIN_COOKIE_NAME);
  if (!token) {
    return null;
  }
  const db = createDb(c.env);
  const [row] = await db
    .select({
      id: adminUsers.id,
      username: adminUsers.username,
      status: adminUsers.status,
      sessionId: adminSessions.id,
    })
    .from(adminSessions)
    .innerJoin(adminUsers, eq(adminUsers.id, adminSessions.adminUserId))
    .where(
      and(
        eq(adminSessions.sessionHash, await sha256Hex(token)),
        isNull(adminSessions.revokedAt),
        gt(adminSessions.expiresAt, new Date()),
        eq(adminUsers.status, "active"),
      ),
    )
    .limit(1);
  if (!row) {
    return null;
  }
  await db
    .update(adminSessions)
    .set({ lastSeenAt: new Date() })
    .where(eq(adminSessions.id, row.sessionId));
  return { id: row.id, username: row.username, status: row.status };
}

async function createAdminSession(c: AppContext, adminUserId: string) {
  const token = createSessionToken();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + ADMIN_SESSION_DAYS * 24 * 60 * 60 * 1000);
  await createDb(c.env)
    .insert(adminSessions)
    .values({
      id: createId("asess"),
      adminUserId,
      sessionHash: await sha256Hex(token),
      expiresAt,
      ip: clientIp(c),
      userAgent: c.req.header("user-agent"),
      createdAt: now,
      lastSeenAt: now,
    });
  await writeSignedCookie(c, ADMIN_COOKIE_NAME, token, expiresAt);
  return expiresAt;
}

adminRoutes.get("/users", async (c) => {
  const { limit, offset, page, pageSize } = pagination(c);
  const q = c.req.query("q")?.trim();
  const status = c.req.query("status")?.trim();
  const plan = c.req.query("plan")?.trim();
  const sortBy = c.req.query("sort_by") === "last_active_at" ? "last_active_at" : "created_at";
  const sortOrder = c.req.query("sort_order") === "asc" ? "asc" : "desc";
  const filters = [
    q ? or(like(users.username, `%${q}%`), like(users.email, `%${q}%`)) : undefined,
    status ? eq(users.status, status) : undefined,
    plan ? eq(users.plan, plan) : undefined,
  ].filter(Boolean);
  const where = filters.length === 0 ? undefined : and(...filters);
  const sortColumn = sortBy === "last_active_at" ? users.lastActiveAt : users.createdAt;
  const sortExpression = sortOrder === "asc" ? asc(sortColumn) : desc(sortColumn);
  const rows = await createDb(c.env)
    .select({
      id: users.id,
      username: users.username,
      email: users.email,
      plan: users.plan,
      planId: users.planId,
      planExpiresAt: users.planExpiresAt,
      status: users.status,
      createdAt: users.createdAt,
      lastActiveAt: users.lastActiveAt,
      passwordHash: users.passwordHash,
      oauthProviders: sql<string | null>`group_concat(DISTINCT ${oauthAccounts.provider})`,
    })
    .from(users)
    .leftJoin(oauthAccounts, eq(oauthAccounts.userId, users.id))
    .where(where)
    .groupBy(users.id)
    .orderBy(sortExpression, desc(users.createdAt))
    .limit(limit)
    .offset(offset);
  const [{ total }] = await createDb(c.env).select({ total: count() }).from(users).where(where);
  return jsonOk(c, {
    items: rows.map(toAdminUserResponse),
    page,
    page_size: pageSize,
    total,
  });
});

adminRoutes.get("/users/:user_id", async (c) => {
  const userId = c.req.param("user_id");
  const db = createDb(c.env);
  const [user] = await db
    .select({
      id: users.id,
      username: users.username,
      email: users.email,
      plan: users.plan,
      planId: users.planId,
      planExpiresAt: users.planExpiresAt,
      status: users.status,
      createdAt: users.createdAt,
      updatedAt: users.updatedAt,
      passwordHash: users.passwordHash,
      oauthProviders: sql<string | null>`group_concat(${oauthAccounts.provider})`,
    })
    .from(users)
    .leftJoin(oauthAccounts, eq(oauthAccounts.userId, users.id))
    .where(eq(users.id, userId))
    .groupBy(users.id)
    .limit(1);
  if (!user) {
    throw new VnextError("NOT_FOUND", "User not found.");
  }
  const userProjects = await db
    .select({
      id: projects.id,
      name: projects.name,
      randomSubdomain: projects.randomSubdomain,
      status: projects.status,
      currentDeploymentId: projects.currentDeploymentId,
      createdAt: projects.createdAt,
    })
    .from(projects)
    .where(and(eq(projects.userId, userId), isNull(projects.deletedAt)))
    .orderBy(desc(projects.createdAt))
    .limit(10);
  const recentDeployments = await db
    .select({
      id: deployments.id,
      projectId: deployments.projectId,
      status: deployments.status,
      source: deployments.source,
      errorCode: deployments.errorCode,
      createdAt: deployments.createdAt,
      finishedAt: deployments.finishedAt,
    })
    .from(deployments)
    .where(eq(deployments.userId, userId))
    .orderBy(desc(deployments.createdAt))
    .limit(10);
  return jsonOk(c, {
    user: toAdminUserResponse(user),
    projects: userProjects,
    recentDeployments,
  });
});
adminRoutes.patch("/users/:user_id/plan", jsonValidator(updatePlanSchema), async (c) => {
  const body = c.req.valid("json");
  const plan = body.plan;
  const planExpiresAt = body.planExpiresAt ? new Date(body.planExpiresAt) : null;
  const userId = c.req.param("user_id");
  const db = createDb(c.env);
  await requireAdminUserTarget(db, userId);

  // 获取当前用户信息
  const [userRow] = await db
    .select({ username: users.username, plan: users.plan, planExpiresAt: users.planExpiresAt })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (!userRow) {
    throw new VnextError("NOT_FOUND", "User not found.");
  }

  const now = new Date();
  await db
    .update(users)
    .set({
      plan,
      planId: plan === "pro" ? "plan_pro" : "plan_free",
      planExpiresAt,
      updatedAt: now,
    })
    .where(eq(users.id, userId));

  // 记录套餐变更事件
  let eventType = "admin_update";
  if (plan === "free") {
    eventType = "admin_downgrade";
  } else if (userRow.plan === "pro") {
    eventType = "admin_renew";
  } else {
    eventType = "admin_upgrade";
  }
  await db.insert(planEntitlementEvents).values({
    id: createId("pee"),
    userId,
    eventType,
    sourceType: "admin",
    sourceId: `${currentAdminId(c)}_${userId}_${Date.now()}`,
    fromPlan: userRow.plan,
    toPlan: plan,
    fromPlanExpiresAt: userRow.planExpiresAt,
    toPlanExpiresAt: planExpiresAt,
    payloadJson: { admin_action: true },
    createdAt: now,
  });

  try {
    await applyPlanChangeSideEffects(c.env, userId, plan);
  } catch (err) {
    console.error("applyPlanChangeSideEffects failed:", err);
  }
  await audit(c, currentAdminId(c), "user.plan.update", "user", userId, {
    plan,
    planExpiresAt: planExpiresAt?.toISOString() ?? null,
    notify_user: body.notify_user === true,
  });
  if (body.notify_user) {
    await sendOperationTemplateMessage(c, {
      userId,
      type: "plan_change",

      variables: {
        username: userRow.username,
        plan_name: plan === "pro" ? "Pro" : "Free",
        expires_at: planExpiresAt ? formatDateYmd(planExpiresAt) : "No expiration",
        ...(body.message_variables ?? {}),
      },
      metadata: { operation: "user.plan.update", plan },
    });
  }
  return jsonOk(c, {});
});
adminRoutes.patch("/users/:user_id/status", jsonValidator(updateStatusSchema), async (c) => {
  const status = c.req.valid("json").status;
  const userId = c.req.param("user_id");
  const db = createDb(c.env);
  await requireAdminUserTarget(db, userId);

  const now = new Date();
  const updateData: Record<string, unknown> = { status, updatedAt: now };

  // 封禁用户时额外处理
  if (status === "banned") {
    // 1. 降级为 free 套餐
    updateData.plan = "free";
    updateData.planId = "plan_free";
    updateData.planExpiresAt = null;
    // 2. 清除 CLI token
    updateData.cliToken = null;
  }

  await db.update(users).set(updateData).where(eq(users.id, userId));

  if (status === "banned") {
    // 3. 删除所有 session
    await db.delete(sessions).where(eq(sessions.userId, userId));
  }

  // 4. 删除项目（带错误处理）
  let deletedProjects = 0;
  if (status !== "active") {
    deletedProjects = await deleteProjectsForUser(c.env, userId).catch((err) => {
      console.error("Failed to delete projects for banned user:", userId, err);
      return 0;
    });
  }

  await audit(c, currentAdminId(c), "user.status.update", "user", userId, {
    status,
    deleted_projects: deletedProjects,
    ...(status === "banned" ? { plan_downgraded: true, sessions_cleared: true } : {}),
  });
  return jsonOk(c, {});
});
adminRoutes.get("/plans", async (c) => {
  return jsonOk(c, { items: await listPlanRows(c.env) });
});

adminRoutes.patch("/plans/:plan_id", jsonValidator(updatePlanConfigSchema), async (c) => {
  const planId = c.req.param("plan_id");
  const input = c.req.valid("json");
  const db = createDb(c.env);
  const [plan] = await db.select({ id: plans.id }).from(plans).where(eq(plans.id, planId)).limit(1);
  if (!plan) {
    throw new VnextError("NOT_FOUND", "Plan config not found.");
  }
  const now = new Date();
  await db
    .update(plans)
    .set({
      ...toPlanUpdate(input),
      updatedAt: now,
    })
    .where(eq(plans.id, planId));
  await rebuildPlansConfigCache(c.env);

  // 关闭密码访问时，清除该套餐所有用户的密码设置和 KV 路由
  if (input.allow_password_access === false) {
    const affectedUsers = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.planId, planId));
    for (const u of affectedUsers) {
      await c.env.DB.prepare(
        "UPDATE projects SET password_enabled = 0, access_password = NULL, updated_at = ? WHERE user_id = ? AND password_enabled = 1",
      )
        .bind(now.getTime(), u.id)
        .run();
      const projRows = await c.env.DB.prepare(
        "SELECT random_subdomain, custom_subdomain FROM projects WHERE user_id = ? AND deleted_at IS NULL",
      )
        .bind(u.id)
        .all<{ random_subdomain: string; custom_subdomain: string | null }>();
      for (const row of projRows.results ?? []) {
        const keys = [row.random_subdomain, row.custom_subdomain].filter(Boolean) as string[];
        await Promise.all(
          keys.map(async (key) => {
            const route = (await c.env.ROUTES.get(key, "json")) as Record<string, unknown> | null;
            if (route && (route.password_enabled || route.password)) {
              route.password_enabled = undefined;
              route.password = undefined;
              await c.env.ROUTES.put(key, JSON.stringify(route));
            }
          }),
        );
      }
    }
  }

  await enqueuePlanUsersRouteSync(c.env, planId);
  await audit(c, currentAdminId(c), "plan.update", "plan", planId, input);
  return jsonOk(c, { plan_id: planId });
});

async function enqueuePlanUsersRouteSync(env: Env, planId: string) {
  const rows = await createDb(env)
    .select({ id: users.id })
    .from(users)
    .where(eq(users.planId, planId));

  for (const row of rows) {
    await enqueueUserRouteSync(env, row.id);
  }
}

adminRoutes.get("/projects", async (c) => {
  const { limit, offset, page, pageSize } = pagination(c);
  const q = c.req.query("q")?.trim();
  const status = c.req.query("status")?.trim();
  const username = c.req.query("username")?.trim();
  const sortBy =
    c.req.query("sort_by") === "last_deployment_at" ? "last_deployment_at" : "created_at";
  const sortOrder = c.req.query("sort_order") === "asc" ? "asc" : "desc";
  const statusFilter =
    status === "failed"
      ? or(
          eq(projects.status, "failed"),
          inArray(projects.routeStatus, ["deploy_failed", "sync_failed"]),
        )
      : status
        ? eq(projects.status, status)
        : undefined;
  const filters = [
    q
      ? or(
          eq(projects.id, q),
          like(projects.name, `%${q}%`),
          like(projects.randomSubdomain, `%${q}%`),
          like(projects.customSubdomain, `%${q}%`),
        )
      : undefined,
    statusFilter,
    username ? like(users.username, `%${username}%`) : undefined,
  ].filter(Boolean);
  const where = filters.length === 0 ? undefined : and(...filters);
  const lastDeploymentAtSort = sql`coalesce(${deployments.finishedAt}, ${deployments.createdAt})`;
  const sortExpression =
    sortBy === "last_deployment_at"
      ? sortOrder === "asc"
        ? asc(lastDeploymentAtSort)
        : desc(lastDeploymentAtSort)
      : sortOrder === "asc"
        ? asc(projects.createdAt)
        : desc(projects.createdAt);
  const rows = await createDb(c.env)
    .select({
      id: projects.id,
      name: projects.name,
      randomSubdomain: projects.randomSubdomain,
      customSubdomain: projects.customSubdomain,
      status: projects.status,
      routeStatus: projects.routeStatus,
      currentDeploymentId: projects.currentDeploymentId,
      isOnline: projects.isOnline,
      userId: projects.userId,
      createdAt: projects.createdAt,
      deploymentCreatedAt: deployments.createdAt,
      deploymentFinishedAt: deployments.finishedAt,
      username: users.username,
    })
    .from(projects)
    .leftJoin(users, eq(projects.userId, users.id))
    .leftJoin(deployments, eq(projects.currentDeploymentId, deployments.id))
    .where(where)
    .orderBy(sortExpression, desc(projects.createdAt))
    .limit(limit)
    .offset(offset);
  const [{ total }] = await createDb(c.env)
    .select({ total: count() })
    .from(projects)
    .leftJoin(users, eq(projects.userId, users.id))
    .where(where);

  // 获取每个项目的自定义域名
  const projectIds = rows.map((r) => r.id);
  const domains = projectIds.length
    ? await createDb(c.env)
        .select({
          projectId: customDomains.projectId,
          domain: customDomains.domain,
          status: customDomains.status,
        })
        .from(customDomains)
        .where(inArray(customDomains.projectId, projectIds))
    : [];
  const domainMap = new Map<string, { domain: string; status: string }[]>();
  for (const d of domains) {
    const list = domainMap.get(d.projectId) || [];
    list.push({ domain: d.domain, status: d.status });
    domainMap.set(d.projectId, list);
  }

  const items = rows.map((r) => ({
    id: r.id,
    name: r.name,
    randomSubdomain: r.randomSubdomain,
    customSubdomain: r.customSubdomain,
    status: r.status,
    routeStatus: r.routeStatus,
    currentDeploymentId: r.currentDeploymentId,
    isOnline: r.isOnline,
    userId: r.userId,
    createdAt: r.createdAt,
    lastDeploymentAt: r.deploymentFinishedAt ?? r.deploymentCreatedAt,
    username: r.username,
    customDomains: domainMap.get(r.id) || [],
  }));

  return jsonOk(c, { items, page, page_size: pageSize, total });
});
adminRoutes.get("/projects/:project_id", async (c) => {
  const projectId = c.req.param("project_id");
  const db = createDb(c.env);
  const [project] = await db
    .select({
      id: projects.id,
      userId: projects.userId,
      name: projects.name,
      randomSubdomain: projects.randomSubdomain,
      customSubdomain: projects.customSubdomain,
      currentDeploymentId: projects.currentDeploymentId,
      previousDeploymentId: projects.previousDeploymentId,
      status: projects.status,
      routeStatus: projects.routeStatus,
      isOnline: projects.isOnline,
      createdAt: projects.createdAt,
      updatedAt: projects.updatedAt,
    })
    .from(projects)
    .where(eq(projects.id, projectId))
    .limit(1);
  if (!project) {
    throw new VnextError("NOT_FOUND", "Project not found.");
  }
  const [owner] = await db
    .select({
      id: users.id,
      username: users.username,
      email: users.email,
      plan: users.plan,
    })
    .from(users)
    .where(eq(users.id, project.userId))
    .limit(1);
  const projectDeployments = await db
    .select({
      id: deployments.id,
      status: deployments.status,
      source: deployments.source,
      fileCount: deployments.fileCount,
      unpackedSize: deployments.unpackedSize,
      errorCode: deployments.errorCode,
      errorMessage: deployments.errorMessage,
      createdAt: deployments.createdAt,
      finishedAt: deployments.finishedAt,
    })
    .from(deployments)
    .where(eq(deployments.projectId, projectId))
    .orderBy(desc(deployments.createdAt))
    .limit(10);
  const today = new Date().toISOString().slice(0, 10);
  const [{ todayPv }] = await db
    .select({ todayPv: sum(dailyProjectStats.htmlPv) })
    .from(dailyProjectStats)
    .where(and(eq(dailyProjectStats.projectId, projectId), eq(dailyProjectStats.date, today)));
  const [{ totalPv }] = await db
    .select({ totalPv: sum(dailyProjectStats.htmlPv) })
    .from(dailyProjectStats)
    .where(eq(dailyProjectStats.projectId, projectId));
  return jsonOk(c, {
    project,
    owner,
    deployments: projectDeployments,
    todayPv: todayPv ?? 0,
    totalPv: totalPv ?? 0,
  });
});

adminRoutes.post("/projects/:project_id/ban", jsonValidator(banProjectSchema), async (c) => {
  const projectId = c.req.param("project_id");
  const input = c.req.valid("json");
  const db = createDb(c.env);
  const [project] = await db.select().from(projects).where(eq(projects.id, projectId)).limit(1);
  if (!project) {
    throw new VnextError("PROJECT_NOT_FOUND", "Project not found.");
  }
  const now = new Date();
  await db
    .update(projects)
    .set({ status: "banned", routeStatus: "banned", updatedAt: now })
    .where(eq(projects.id, projectId));
  await deleteProjectRoutes(c.env, project.id, project.randomSubdomain, project.customSubdomain);
  await audit(c, currentAdminId(c), "project.ban", "project", projectId, {
    reason: input.reason,
  });
  return jsonOk(c, { project_id: projectId, status: "banned" });
});

adminRoutes.post("/projects/:project_id/unban", async (c) => {
  const projectId = c.req.param("project_id");
  const db = createDb(c.env);
  const [project] = await db.select().from(projects).where(eq(projects.id, projectId)).limit(1);
  if (!project) {
    throw new VnextError("PROJECT_NOT_FOUND", "Project not found.");
  }
  if (!project.currentDeploymentId) {
    await db
      .update(projects)
      .set({ status: "pending", routeStatus: "pending", updatedAt: new Date() })
      .where(eq(projects.id, projectId));
    await audit(c, currentAdminId(c), "project.unban", "project", projectId, {
      route_restored: false,
    });
    return jsonOk(c, { project_id: projectId, status: "pending", route_status: "pending" });
  }
  await routeMaintenanceQueue(c.env).send({
    type: "route_sync",
    project_id: projectId,
    deployment_id: project.currentDeploymentId,
  });
  await db
    .update(projects)
    .set({ status: "active", routeStatus: "syncing", updatedAt: new Date() })
    .where(eq(projects.id, projectId));
  await audit(c, currentAdminId(c), "project.unban", "project", projectId, {
    route_restored: true,
  });
  return jsonOk(c, { project_id: projectId, status: "active", route_status: "syncing" });
});

adminRoutes.delete("/projects/:project_id", async (c) => {
  const projectId = c.req.param("project_id");
  const input = await readOptionalJson(c, adminDeleteProjectSchema, emptyAdminDeleteProjectInput);
  const db = createDb(c.env);
  const [project] = await db.select().from(projects).where(eq(projects.id, projectId)).limit(1);
  if (!project) {
    throw new VnextError("NOT_FOUND", "Project not found.");
  }
  if (project.status === "deleted") {
    throw new VnextError("BAD_REQUEST", "Project is already deleted.");
  }
  const { deleteProjectData } = await import("./projects.js");
  await deleteProjectData(c.env, project);
  await audit(c, currentAdminId(c), "project.delete", "project", projectId, {
    name: project.name,
    notify_user: input.notify_user === true,
  });
  if (input.notify_user) {
    await sendOperationTemplateMessage(c, {
      userId: project.userId,
      type: "project_delete",

      variables: {
        project_name: project.name,
        ...(input.message_variables ?? {}),
      },
      metadata: { operation: "project.delete", project_id: projectId },
    });
  }
  return jsonOk(c, { project_id: projectId, status: "deleted" });
});

adminRoutes.get("/deployments", async (c) => {
  const { limit, offset, page, pageSize } = pagination(c);
  const status = c.req.query("status")?.trim();
  const projectId = c.req.query("project_id")?.trim();
  const filters = [
    status ? eq(deployments.status, status) : undefined,
    projectId ? eq(deployments.projectId, projectId) : undefined,
  ].filter(Boolean);
  const where = filters.length === 0 ? undefined : and(...filters);
  const rows = await createDb(c.env)
    .select({
      id: deployments.id,
      projectId: deployments.projectId,
      userId: deployments.userId,
      status: deployments.status,
      source: deployments.source,
      fileCount: deployments.fileCount,
      unpackedSize: deployments.unpackedSize,
      errorCode: deployments.errorCode,
      errorMessage: deployments.errorMessage,
      createdAt: deployments.createdAt,
      finishedAt: deployments.finishedAt,
      sourceBytes: deploymentMetrics.sourceBytes,
      totalMs: deploymentMetrics.totalMs,
      queuedMs: deploymentMetrics.queuedMs,
      validateMs: deploymentMetrics.validateMs,
      uploadMs: deploymentMetrics.uploadMs,
      routeCheckMs: deploymentMetrics.routeCheckMs,
      projectName: projects.name,
      username: users.username,
    })
    .from(deployments)
    .innerJoin(projects, eq(deployments.projectId, projects.id))
    .innerJoin(users, eq(deployments.userId, users.id))
    .leftJoin(deploymentMetrics, eq(deploymentMetrics.deploymentId, deployments.id))
    .where(where)
    .orderBy(desc(deployments.createdAt))
    .limit(limit)
    .offset(offset);
  const [{ total }] = await createDb(c.env)
    .select({ total: count() })
    .from(deployments)
    .where(where);
  return jsonOk(c, { items: rows, page, page_size: pageSize, total });
});

adminRoutes.get("/redeem-codes", async (c) => {
  const { limit, offset, page, pageSize } = pagination(c);
  const status = c.req.query("status")?.trim();
  const usageStatus = c.req.query("usage_status")?.trim();
  const filters = [
    status ? eq(redeemCodes.status, status) : undefined,
    usageStatus === "unused" ? eq(redeemCodes.usedCount, 0) : undefined,
    usageStatus === "used" ? gt(redeemCodes.usedCount, 0) : undefined,
    usageStatus === "available"
      ? sql`${redeemCodes.usedCount} < ${redeemCodes.maxUses}`
      : undefined,
    usageStatus === "exhausted"
      ? sql`${redeemCodes.usedCount} >= ${redeemCodes.maxUses}`
      : undefined,
  ].filter(Boolean);
  const where = filters.length === 0 ? undefined : and(...filters);
  const rows = await createDb(c.env)
    .select()
    .from(redeemCodes)
    .where(where)
    .orderBy(desc(redeemCodes.createdAt))
    .limit(limit)
    .offset(offset);
  const [{ total }] = await createDb(c.env)
    .select({ total: count() })
    .from(redeemCodes)
    .where(where);
  return jsonOk(c, { items: rows, page, page_size: pageSize, total });
});

adminRoutes.post("/redeem-codes", jsonValidator(createRedeemCodeSchema), async (c) => {
  const input = c.req.valid("json");
  const db = createDb(c.env);
  const now = new Date();
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const adminId = currentAdminId(c);
  const rows = [];
  const generatedCodes = new Set<string>();

  for (let index = 0; index < input.quantity; index++) {
    const id = createId("rc");
    const code = await generateUniqueRedeemCode(db, alphabet, generatedCodes);
    generatedCodes.add(code);
    rows.push({
      id,
      code,
      plan: input.plan,
      durationDays: input.duration_days,
      maxUses: input.max_uses,
      usedCount: 0,
      status: "active",
      expiresAt: null,
      createdByAdminUserId: adminId,
      createdAt: now,
      updatedAt: now,
    });
  }

  for (const row of rows) {
    try {
      await db.insert(redeemCodes).values(row);
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throw new VnextError("INTERNAL_ERROR", "Failed to generate unique redeem code.");
      }
      throw error;
    }
  }
  await audit(c, adminId, "redeem_code.create", "redeem_code", rows[0].id, {
    plan: input.plan,
    duration_days: input.duration_days,
    max_uses: input.max_uses,
    quantity: input.quantity,
  });
  return jsonOk(c, {
    redeem_code_id: rows[0].id,
    code: rows[0].code,
    status: "active",
    items: rows.map((row) => ({ redeem_code_id: row.id, code: row.code, status: row.status })),
  });
});

adminRoutes.patch(
  "/redeem-codes/:redeem_code_id/status",
  jsonValidator(updateRedeemCodeStatusSchema),
  async (c) => {
    const id = c.req.param("redeem_code_id");
    const status = c.req.valid("json").status;
    const db = createDb(c.env);
    await requireRedeemCodeTarget(db, id);
    await db
      .update(redeemCodes)
      .set({ status, updatedAt: new Date() })
      .where(eq(redeemCodes.id, id));
    await audit(c, currentAdminId(c), "redeem_code.status.update", "redeem_code", id, {
      status,
    });
    return jsonOk(c, { redeem_code_id: id, status });
  },
);

adminRoutes.patch(
  "/redeem-codes/:redeem_code_id",
  jsonValidator(updateRedeemCodeSchema),
  async (c) => {
    const id = c.req.param("redeem_code_id");
    const input = c.req.valid("json");
    const db = createDb(c.env);
    const redeemCode = await requireRedeemCodeTarget(db, id);
    if (input.max_uses !== undefined && input.max_uses < redeemCode.usedCount) {
      throw new VnextError("BAD_REQUEST", "Max uses cannot be lower than the current used count.");
    }
    const patch = {
      ...(input.duration_days !== undefined ? { durationDays: input.duration_days } : {}),
      ...(input.max_uses !== undefined ? { maxUses: input.max_uses } : {}),
      updatedAt: new Date(),
    };
    await db.update(redeemCodes).set(patch).where(eq(redeemCodes.id, id));
    await audit(c, currentAdminId(c), "redeem_code.update", "redeem_code", id, input);
    return jsonOk(c, {
      redeem_code_id: id,
      duration_days: input.duration_days ?? redeemCode.durationDays,
      max_uses: input.max_uses ?? redeemCode.maxUses,
    });
  },
);

adminRoutes.delete("/redeem-codes/:redeem_code_id", async (c) => {
  const id = c.req.param("redeem_code_id");
  const db = createDb(c.env);
  await requireRedeemCodeTarget(db, id);
  await db.delete(redeemCodes).where(eq(redeemCodes.id, id));
  await audit(c, currentAdminId(c), "redeem_code.delete", "redeem_code", id, {});
  return jsonOk(c, { redeem_code_id: id, deleted: true });
});

adminRoutes.post("/redeem-codes/bulk", jsonValidator(bulkRedeemCodeActionSchema), async (c) => {
  const input = c.req.valid("json");
  const db = createDb(c.env);
  const uniqueIds = [...new Set(input.ids)];
  const existingRows = await db
    .select({ id: redeemCodes.id })
    .from(redeemCodes)
    .where(inArray(redeemCodes.id, uniqueIds));
  if (existingRows.length !== uniqueIds.length) {
    throw new VnextError("NOT_FOUND", "Redeem code not found.");
  }
  const ids = existingRows.map((row) => row.id);

  if (input.action === "status") {
    await db
      .update(redeemCodes)
      .set({ status: input.status, updatedAt: new Date() })
      .where(inArray(redeemCodes.id, ids));
    await audit(c, currentAdminId(c), "redeem_code.bulk_status.update", "redeem_code", "bulk", {
      count: ids.length,
      status: input.status,
    });
    return jsonOk(c, { ids, count: ids.length, status: input.status });
  }

  await db.delete(redeemCodes).where(inArray(redeemCodes.id, ids));
  await audit(c, currentAdminId(c), "redeem_code.bulk_delete", "redeem_code", "bulk", {
    count: ids.length,
  });
  return jsonOk(c, { ids, count: ids.length, deleted: true });
});

adminRoutes.get("/messages", async (c) => {
  const { limit, offset, page, pageSize } = pagination(c);
  const type = c.req.query("type")?.trim();
  const filters = [
    ne(messages.status, "deleted"),
    type && ["admin", "system"].includes(type) ? eq(messages.type, type) : undefined,
  ].filter(Boolean);
  const where = filters.length === 0 ? undefined : and(...filters);
  const db = createDb(c.env);
  const rows = await db
    .select({
      id: messages.id,
      title: messages.title,
      content: messages.content,
      type: messages.type,
      level: messages.level,
      source: messages.source,
      templateId: messages.templateId,
      targetType: messages.targetType,
      status: messages.status,
      sentAt: messages.sentAt,
      createdAt: messages.createdAt,
      recipientCount: count(messageRecipients.id),
      readCount: sql<number>`sum(case when ${messageRecipients.readAt} is not null then 1 else 0 end)`,
    })
    .from(messages)
    .leftJoin(messageRecipients, eq(messageRecipients.messageId, messages.id))
    .where(where)
    .groupBy(messages.id)
    .orderBy(desc(messages.createdAt))
    .limit(limit)
    .offset(offset);
  const [{ total }] = await db.select({ total: count() }).from(messages).where(where);
  const items = rows.map((row) => ({
    ...row,
    title: normalizeMessageTextForAdmin(row.title),
    content: normalizeMessageTextForAdmin(row.content),
  }));
  return jsonOk(c, { items, page, page_size: pageSize, total });
});

adminRoutes.post("/messages", jsonValidator(createAdminMessageSchema), async (c) => {
  const input = c.req.valid("json");
  const db = createDb(c.env);
  const userIds = input.target_type === "user" ? await requireUserIds(db, input.user_ids) : [];
  let title: string | Record<string, string> = input.title ?? "";
  let content: string | Record<string, string> = input.content ?? "";
  let type = input.type;
  let level = input.level;
  let source: "manual" | "template" = "manual";
  let metadata: Record<string, unknown> = { manual_send: true };

  if (input.template_id) {
    const template = await requireMessageTemplateTarget(db, input.template_id);
    if (template.status !== "active") {
      throw new VnextError("MESSAGE_TEMPLATE_INVALID", "Message template is not available.");
    }
    const rendered = renderMessageTemplate(template, input.variables ?? {});
    title = rendered.title;
    content = rendered.content;
    type = "system";
    level = template.level as typeof level;
    source = "template";
    metadata = {
      ...metadata,
      template_code: template.code,
      variables: input.variables ?? {},
    };
  }
  const messageId = await sendAdminMessage(db, {
    targetType: input.target_type,
    userIds,
    title,
    content,
    type,
    level,
    source,
    templateId: input.template_id ?? null,
    senderAdminUserId: currentAdminId(c),
    metadata,
  });
  await audit(c, currentAdminId(c), "message.send", "message", messageId, {
    count: input.target_type === "all" ? 0 : userIds.length,
    target_type: input.target_type,
    template_id: input.template_id ?? null,
  });
  return jsonOk(c, { message_id: messageId });
});

adminRoutes.delete("/messages/:message_id", async (c) => {
  const id = c.req.param("message_id");
  const db = createDb(c.env);
  await requireMessageTarget(db, id);
  await db
    .update(messages)
    .set({ status: "deleted", updatedAt: new Date() })
    .where(eq(messages.id, id));
  await audit(c, currentAdminId(c), "message.delete", "message", id, {});
  return jsonOk(c, { message_id: id, deleted: true });
});

adminRoutes.get("/message-templates", async (c) => {
  const { limit, offset, page, pageSize } = pagination(c);
  const status = c.req.query("status")?.trim();
  const type = c.req.query("type")?.trim();
  const filters = [
    status && ["active", "disabled"].includes(status)
      ? eq(messageTemplates.status, status)
      : undefined,
    type && ["manual", "project_delete", "plan_change"].includes(type)
      ? eq(messageTemplates.type, type)
      : undefined,
  ].filter(Boolean);
  const where = filters.length === 0 ? undefined : and(...filters);
  const db = createDb(c.env);
  const rows = await db
    .select()
    .from(messageTemplates)
    .where(where)
    .orderBy(desc(messageTemplates.updatedAt))
    .limit(limit)
    .offset(offset);
  const [{ total }] = await db.select({ total: count() }).from(messageTemplates).where(where);
  return jsonOk(c, {
    items: rows.map(toMessageTemplateResponse),
    page,
    page_size: pageSize,
    total,
  });
});

adminRoutes.post("/message-templates", jsonValidator(messageTemplateSchema), async (c) => {
  const input = c.req.valid("json");
  const db = createDb(c.env);

  if (input.status === "active") {
    await assertNoActiveMessageTemplateForType(db, input.type);
  }

  const id = createId("tpl");
  const code = input.code ?? `${input.type}_${id.slice(4)}`;
  const now = new Date();
  try {
    await db.insert(messageTemplates).values({
      id,
      code,
      name: input.name,
      type: input.type,
      level: input.level,
      titleTemplate: JSON.stringify(input.title_template),
      contentTemplate: JSON.stringify(input.content_template),
      variablesJson: fixedMessageTemplateVariables(input.type),
      status: input.status,
      createdByAdminUserId: currentAdminId(c),
      createdAt: now,
      updatedAt: now,
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new VnextError(
        "MESSAGE_TEMPLATE_CODE_TAKEN",
        "Message template code is already taken.",
      );
    }
    throw error;
  }
  await audit(c, currentAdminId(c), "message_template.create", "message_template", id, input);
  return jsonOk(c, { template_id: id });
});

adminRoutes.patch(
  "/message-templates/:template_id",
  jsonValidator(updateMessageTemplateSchema),
  async (c) => {
    const id = c.req.param("template_id");
    const input = c.req.valid("json");
    const db = createDb(c.env);
    const current = await requireMessageTemplateTarget(db, id);
    const nextType = input.type ?? (current.type as z.infer<typeof templateTypeSchema>);
    const nextStatus = input.status ?? current.status;
    if (nextStatus === "active") {
      await assertNoActiveMessageTemplateForType(db, nextType, id);
    }
    const updateData: Record<string, unknown> = { updatedAt: new Date() };
    if (input.name !== undefined) updateData.name = input.name;
    if (input.type !== undefined) updateData.type = input.type;
    if (input.level !== undefined) updateData.level = input.level;
    if (input.title_template !== undefined)
      updateData.titleTemplate = JSON.stringify(input.title_template);
    if (input.content_template !== undefined)
      updateData.contentTemplate = JSON.stringify(input.content_template);
    if (input.type !== undefined)
      updateData.variablesJson = fixedMessageTemplateVariables(input.type);
    if (input.status !== undefined) updateData.status = input.status;
    await db.update(messageTemplates).set(updateData).where(eq(messageTemplates.id, id));
    await audit(c, currentAdminId(c), "message_template.update", "message_template", id, input);
    return jsonOk(c, { template_id: id });
  },
);

adminRoutes.patch(
  "/message-templates/:template_id/status",
  jsonValidator(updateMessageTemplateStatusSchema),
  async (c) => {
    const id = c.req.param("template_id");
    const input = c.req.valid("json");
    const db = createDb(c.env);
    const current = await requireMessageTemplateTarget(db, id);
    if (input.status === "active") {
      await assertNoActiveMessageTemplateForType(
        db,
        current.type as z.infer<typeof templateTypeSchema>,
        id,
      );
    }
    await db
      .update(messageTemplates)
      .set({ status: input.status, updatedAt: new Date() })
      .where(eq(messageTemplates.id, id));
    await audit(
      c,
      currentAdminId(c),
      "message_template.status.update",
      "message_template",
      id,
      input,
    );
    return jsonOk(c, { template_id: id, status: input.status });
  },
);

adminRoutes.delete("/message-templates/:template_id", async (c) => {
  const id = c.req.param("template_id");
  const db = createDb(c.env);
  await requireMessageTemplateTarget(db, id);
  await db.delete(messageTemplates).where(eq(messageTemplates.id, id));
  await audit(c, currentAdminId(c), "message_template.delete", "message_template", id, {});
  return jsonOk(c, { template_id: id, deleted: true });
});

adminRoutes.post(
  "/message-templates/:template_id/render-preview",
  jsonValidator(renderMessageTemplateSchema),
  async (c) => {
    const id = c.req.param("template_id");
    const input = c.req.valid("json");
    const template = await requireMessageTemplateTarget(createDb(c.env), id);
    return jsonOk(c, renderMessageTemplate(template, input.variables));
  },
);

adminRoutes.post(
  "/message-templates/localize",
  jsonValidator(localizeMessageTemplateSchema),
  async (c) => {
    const input = c.req.valid("json");
    const db = createDb(c.env);
    const [model] = await db.select().from(aiModels).where(eq(aiModels.enabled, true)).limit(1);
    if (!model) {
      throw new VnextError("BAD_REQUEST", "请先启用一个 AI 模型。");
    }

    const items = await localizeMessageTemplateWithAi(model, {
      sourceTitle: input.source_title.trim(),
      sourceContent: input.source_content.trim(),
      targetLocales: input.target_locales,
      variables: input.variables,
    });
    return jsonOk(c, { items });
  },
);

adminRoutes.post(
  "/announcements/localize",
  jsonValidator(localizeAnnouncementSchema),
  async (c) => {
    const input = c.req.valid("json");
    const db = createDb(c.env);
    const [model] = await db.select().from(aiModels).where(eq(aiModels.enabled, true)).limit(1);
    if (!model) {
      throw new VnextError("BAD_REQUEST", "请先启用一个 AI 模型。");
    }

    const localized = await localizeMessageTemplateWithAi(model, {
      sourceTitle: input.source_title.trim(),
      sourceContent: input.source_content.trim(),
      targetLocales: input.target_locales,
      variables: [],
    });
    const title: Record<string, string> = {};
    const content: Record<string, string> = {};
    for (const locale of input.target_locales) {
      const item = localized[locale];
      if (!item) continue;
      title[locale] = item.title_template;
      content[locale] = item.content_template;
    }

    return jsonOk(c, { items: { title, content } });
  },
);

// Payment Channels
adminRoutes.get("/payment-channels", async (c) => {
  const channels = await listPaymentChannels(c.env);
  return jsonOk(c, { items: channels.map(toPaymentChannelResponse) });
});

adminRoutes.patch(
  "/payment-channels/:provider",
  jsonValidator(updatePaymentChannelSchema),
  async (c) => {
    const provider = paymentProviderSchema.parse(c.req.param("provider"));
    const input = c.req.valid("json");
    const existing = (await listPaymentChannels(c.env)).find((item) => item.provider === provider);
    if (!existing) {
      throw new VnextError("NOT_FOUND", "Payment channel not found.");
    }
    const config = mergePaymentChannelConfig(existing.config, input.config);
    const channel = await updatePaymentChannel(c.env, provider, {
      name: input.name,
      enabled: input.enabled,
      isDefault: input.is_default,
      sortOrder: input.sort_order,
      config,
    });
    await audit(c, currentAdminId(c), "payment_channel.update", "payment_channel", provider, {
      provider,
      enabled: channel.enabled,
      is_default: channel.isDefault,
    });
    return jsonOk(c, { item: toPaymentChannelResponse(channel) });
  },
);

// AI Models
const aiModelSchema = z.object({
  provider: z.enum(["openai", "anthropic"]),
  name: z.string().min(1).max(80),
  base_url: z.string().min(1).max(500),
  api_key: z.string().min(1).max(500),
  model: z.string().min(1).max(200),
  enabled: z.boolean().default(false),
});

const updateAiModelSchema = aiModelSchema.partial();

adminRoutes.get("/ai-models", async (c) => {
  const db = createDb(c.env);
  const rows = await db.select().from(aiModels).orderBy(desc(aiModels.createdAt));
  return jsonOk(c, { items: rows.map(toAiModelResponse) });
});

adminRoutes.post("/ai-models", jsonValidator(aiModelSchema), async (c) => {
  const input = c.req.valid("json");
  const db = createDb(c.env);
  const id = createId("aim");

  // Auto-disable others when enabling
  if (input.enabled) {
    await db.update(aiModels).set({ enabled: false }).where(eq(aiModels.enabled, true));
  }

  const now = new Date();
  await db.insert(aiModels).values({
    id,
    provider: input.provider,
    name: input.name,
    baseUrl: input.base_url,
    apiKey: input.api_key,
    model: input.model,
    enabled: input.enabled,
    createdAt: now,
    updatedAt: now,
  });
  await audit(
    c,
    currentAdminId(c),
    "ai_model.create",
    "ai_model",
    id,
    sanitizeAiModelPayload(input),
  );
  return jsonOk(c, { model_id: id });
});

adminRoutes.patch("/ai-models/:model_id", jsonValidator(updateAiModelSchema), async (c) => {
  const id = c.req.param("model_id");
  const input = c.req.valid("json");
  const db = createDb(c.env);

  if (input.enabled === true) {
    await db.update(aiModels).set({ enabled: false }).where(eq(aiModels.enabled, true));
  }

  const updateData: Record<string, unknown> = { updatedAt: new Date() };
  if (input.provider !== undefined) updateData.provider = input.provider;
  if (input.name !== undefined) updateData.name = input.name;
  if (input.base_url !== undefined) updateData.baseUrl = input.base_url;
  if (
    input.api_key !== undefined &&
    input.api_key.trim() !== "" &&
    !isMaskedApiKey(input.api_key)
  ) {
    updateData.apiKey = input.api_key;
  }
  if (input.model !== undefined) updateData.model = input.model;
  if (input.enabled !== undefined) updateData.enabled = input.enabled;

  await db.update(aiModels).set(updateData).where(eq(aiModels.id, id));
  await audit(
    c,
    currentAdminId(c),
    "ai_model.update",
    "ai_model",
    id,
    sanitizeAiModelPayload(input),
  );
  return jsonOk(c, { model_id: id });
});

adminRoutes.delete("/ai-models/:model_id", async (c) => {
  const id = c.req.param("model_id");
  const db = createDb(c.env);
  await db.delete(aiModels).where(eq(aiModels.id, id));
  await audit(c, currentAdminId(c), "ai_model.delete", "ai_model", id, {});
  return jsonOk(c, { model_id: id, deleted: true });
});

// Orders
adminRoutes.get("/orders", async (c) => {
  const { limit, offset, page, pageSize } = pagination(c);
  const orderIdParam = c.req.query("order_id")?.trim();
  const status = c.req.query("status")?.trim();
  const userId = c.req.query("user_id")?.trim();
  const billingPeriod = c.req.query("billing_period")?.trim();
  const username = c.req.query("username")?.trim();
  const createdFrom = c.req.query("created_from")?.trim();
  let resolvedUserId = userId;
  if (username && !userId) {
    const [found] = await createDb(c.env)
      .select({ id: users.id })
      .from(users)
      .where(like(users.username, `%${username}%`))
      .limit(1);
    if (found) resolvedUserId = found.id;
    else return jsonOk(c, { items: [], page, page_size: pageSize, total: 0 });
  }
  const createdTo = c.req.query("created_to")?.trim();
  const paidFrom = c.req.query("paid_from")?.trim();
  const paidTo = c.req.query("paid_to")?.trim();
  const filters = [
    orderIdParam ? eq(orders.id, orderIdParam) : undefined,
    status ? eq(orders.status, status) : undefined,
    resolvedUserId ? eq(orders.userId, resolvedUserId) : undefined,
    billingPeriod ? eq(orders.billingPeriod, billingPeriod) : undefined,
    createdFrom ? gte(orders.createdAt, businessDateBoundary(createdFrom, "start")) : undefined,
    createdTo ? lte(orders.createdAt, businessDateBoundary(createdTo, "end")) : undefined,
    paidFrom ? gte(orders.paidAt, businessDateBoundary(paidFrom, "start")) : undefined,
    paidTo ? lte(orders.paidAt, businessDateBoundary(paidTo, "end")) : undefined,
  ].filter(Boolean);
  const where = filters.length === 0 ? undefined : and(...filters);
  const rows = await createDb(c.env)
    .select()
    .from(orders)
    .where(where)
    .orderBy(desc(orders.createdAt))
    .limit(limit)
    .offset(offset);
  const [{ total }] = await createDb(c.env).select({ total: count() }).from(orders).where(where);

  const userIds = [...new Set(rows.map((r) => r.userId))];
  const userMap = new Map<string, string>();
  if (userIds.length) {
    const userList = await createDb(c.env)
      .select({ id: users.id, username: users.username })
      .from(users)
      .where(inArray(users.id, userIds));
    for (const u of userList) userMap.set(u.id, u.username);
  }

  const items = rows.map((r) => ({
    ...r,
    username: userMap.get(r.userId) ?? null,
  }));

  return jsonOk(c, { items, page, page_size: pageSize, total });
});

// Payment Events
adminRoutes.get("/payment-events", async (c) => {
  const { limit, offset, page, pageSize } = pagination(c);
  const orderId = c.req.query("order_id")?.trim();
  const outTradeNo = c.req.query("out_trade_no")?.trim();
  const providerTradeNo = c.req.query("provider_trade_no")?.trim();
  const status = c.req.query("status")?.trim();
  const filters = [
    orderId ? eq(paymentEvents.orderId, orderId) : undefined,
    outTradeNo ? eq(paymentEvents.outTradeNo, outTradeNo) : undefined,
    providerTradeNo ? eq(paymentEvents.providerTradeNo, providerTradeNo) : undefined,
    status ? eq(paymentEvents.status, status) : undefined,
  ].filter(Boolean);
  const where = filters.length === 0 ? undefined : and(...filters);
  const rows = await createDb(c.env)
    .select()
    .from(paymentEvents)
    .where(where)
    .orderBy(desc(paymentEvents.createdAt))
    .limit(limit)
    .offset(offset);
  const [{ total }] = await createDb(c.env)
    .select({ total: count() })
    .from(paymentEvents)
    .where(where);
  return jsonOk(c, { items: rows, page, page_size: pageSize, total });
});

// Plan Entitlement Events
adminRoutes.get("/plan-entitlement-events", async (c) => {
  const { limit, offset, page, pageSize } = pagination(c);
  const userId = c.req.query("user_id")?.trim();
  const filters = [userId ? eq(planEntitlementEvents.userId, userId) : undefined].filter(Boolean);
  const where = filters.length === 0 ? undefined : and(...filters);
  const rows = await createDb(c.env)
    .select()
    .from(planEntitlementEvents)
    .where(where)
    .orderBy(desc(planEntitlementEvents.createdAt))
    .limit(limit)
    .offset(offset);
  const [{ total }] = await createDb(c.env)
    .select({ total: count() })
    .from(planEntitlementEvents)
    .where(where);

  const userIds = [...new Set(rows.map((r) => r.userId))];
  const userMap = new Map<string, string>();
  if (userIds.length) {
    const userList = await createDb(c.env)
      .select({ id: users.id, username: users.username })
      .from(users)
      .where(inArray(users.id, userIds));
    for (const u of userList) userMap.set(u.id, u.username);
  }

  const items = rows.map((r) => ({
    ...r,
    username: userMap.get(r.userId) ?? null,
  }));

  return jsonOk(c, { items, page, page_size: pageSize, total });
});

// Redeem Code Uses
adminRoutes.get("/redeem-code-uses", async (c) => {
  const { limit, offset, page, pageSize } = pagination(c);
  const codeId = c.req.query("code_id")?.trim();
  const filters = [codeId ? eq(redeemCodeUses.redeemCodeId, codeId) : undefined].filter(Boolean);
  const where = filters.length === 0 ? undefined : and(...filters);
  const rows = await createDb(c.env)
    .select()
    .from(redeemCodeUses)
    .where(where)
    .orderBy(desc(redeemCodeUses.createdAt))
    .limit(limit)
    .offset(offset);
  const [{ total }] = await createDb(c.env)
    .select({ total: count() })
    .from(redeemCodeUses)
    .where(where);

  const userIds = [...new Set(rows.map((r) => r.userId))];
  const codeIds = [...new Set(rows.map((r) => r.redeemCodeId))];
  const userMap = new Map<string, string>();
  const codeMap = new Map<string, string>();
  if (userIds.length) {
    const userList = await createDb(c.env)
      .select({ id: users.id, username: users.username })
      .from(users)
      .where(inArray(users.id, userIds));
    for (const u of userList) userMap.set(u.id, u.username);
  }
  if (codeIds.length) {
    const codeList = await createDb(c.env)
      .select({ id: redeemCodes.id, code: redeemCodes.code })
      .from(redeemCodes)
      .where(inArray(redeemCodes.id, codeIds));
    for (const c of codeList) codeMap.set(c.id, c.code);
  }

  const items = rows.map((r) => ({
    ...r,
    username: userMap.get(r.userId) ?? null,
    code: codeMap.get(r.redeemCodeId) ?? null,
  }));

  return jsonOk(c, { items, page, page_size: pageSize, total });
});

adminRoutes.get("/audit-logs", async (c) => {
  const { limit, offset, page, pageSize } = pagination(c);
  const action = c.req.query("action")?.trim();
  const targetType = c.req.query("target_type")?.trim();
  const targetId = c.req.query("target_id")?.trim();
  const filters = [
    action ? eq(adminAuditLogs.action, action) : undefined,
    targetType ? eq(adminAuditLogs.targetType, targetType) : undefined,
    targetId ? eq(adminAuditLogs.targetId, targetId) : undefined,
  ].filter(Boolean);
  const where = filters.length === 0 ? undefined : and(...filters);
  const rows = await createDb(c.env)
    .select()
    .from(adminAuditLogs)
    .where(where)
    .orderBy(desc(adminAuditLogs.createdAt))
    .limit(limit)
    .offset(offset);
  const [{ total }] = await createDb(c.env)
    .select({ total: count() })
    .from(adminAuditLogs)
    .where(where);
  return jsonOk(c, { items: rows, page, page_size: pageSize, total });
});

adminRoutes.get("/announcements", async (c) => {
  const { limit, offset, page, pageSize } = pagination(c);
  const status = c.req.query("status")?.trim();
  const filters = [
    status && ["draft", "published", "archived"].includes(status)
      ? eq(announcements.status, status)
      : undefined,
  ].filter(Boolean);
  const where = filters.length === 0 ? undefined : and(...filters);
  const db = createDb(c.env);
  const rows = await db
    .select()
    .from(announcements)
    .where(where)
    .orderBy(desc(announcements.updatedAt))
    .limit(limit)
    .offset(offset);
  const [{ total }] = await db.select({ total: count() }).from(announcements).where(where);
  const items = rows.map((r) => ({
    ...r,
    title: safeJsonParse(r.title),
    content: safeJsonParse(r.content),
  }));
  return jsonOk(c, { items, page, page_size: pageSize, total });
});

adminRoutes.post("/announcements", jsonValidator(announcementSchema), async (c) => {
  const input = c.req.valid("json");
  const now = new Date();
  const id = createId("ann");
  await createDb(c.env)
    .insert(announcements)
    .values({
      id,
      title: JSON.stringify(input.title),
      content: JSON.stringify(input.content),
      level: input.level,
      status: input.status,
      publishedAt: input.status === "published" ? now : null,
      createdByAdminUserId: currentAdminId(c),
      createdAt: now,
      updatedAt: now,
    });
  await audit(c, currentAdminId(c), "announcement.create", "announcement", id, input);
  return jsonOk(c, { announcement_id: id });
});

adminRoutes.patch(
  "/announcements/:announcementId",
  jsonValidator(updateAnnouncementSchema),
  async (c) => {
    const id = c.req.param("announcementId");
    await requireAnnouncementTarget(createDb(c.env), id);
    const input = c.req.valid("json");
    const now = new Date();
    const nextStatus = input.status;
    await createDb(c.env)
      .update(announcements)
      .set({
        ...(input.title !== undefined && { title: JSON.stringify(input.title) }),
        ...(input.content !== undefined && { content: JSON.stringify(input.content) }),
        level: input.level,
        status: input.status,
        publishedAt: nextStatus === "published" ? now : undefined,
        updatedAt: now,
      })
      .where(eq(announcements.id, id));
    await audit(c, currentAdminId(c), "announcement.update", "announcement", id, input);
    return jsonOk(c, { announcement_id: id });
  },
);

adminRoutes.patch(
  "/announcements/:announcementId/status",
  jsonValidator(updateAnnouncementStatusSchema),
  async (c) => {
    const id = c.req.param("announcementId");
    await requireAnnouncementTarget(createDb(c.env), id);
    const input = c.req.valid("json");
    const now = new Date();
    await createDb(c.env)
      .update(announcements)
      .set({
        status: input.status,
        publishedAt: input.status === "published" ? now : undefined,
        updatedAt: now,
      })
      .where(eq(announcements.id, id));
    await audit(c, currentAdminId(c), "announcement.status.update", "announcement", id, input);
    return jsonOk(c, { announcement_id: id, status: input.status });
  },
);

adminRoutes.delete("/announcements/:announcementId", async (c) => {
  const id = c.req.param("announcementId");
  await requireAnnouncementTarget(createDb(c.env), id);
  const db = createDb(c.env);
  await db.delete(announcementReads).where(eq(announcementReads.announcementId, id));
  await db.delete(announcements).where(eq(announcements.id, id));
  await audit(c, currentAdminId(c), "announcement.delete", "announcement", id, {});
  return jsonOk(c, { announcement_id: id, deleted: true });
});

adminRoutes.get("/settings/maintenance", async (c) => {
  return jsonOk(c, await readMaintenanceSetting(c));
});

adminRoutes.put("/settings/maintenance", jsonValidator(maintenanceSchema), async (c) => {
  const input = c.req.valid("json");
  await writeSystemSetting(
    c,
    MAINTENANCE_SETTING_KEY,
    input,
    "Platform maintenance mode settings.",
  );
  await syncMaintenanceSettingToKv(c.env.CONFIG, input);
  await audit(c, currentAdminId(c), "settings.maintenance.update", "system", "maintenance", input);
  return jsonOk(c, input);
});

adminRoutes.get("/settings/rate-limits", async (c) => {
  return jsonOk(c, await readRateLimitSetting(c));
});

adminRoutes.put("/settings/rate-limits", jsonValidator(rateLimitSchema), async (c) => {
  const input = c.req.valid("json");
  await writeSystemSetting(
    c,
    RATE_LIMITS_SETTING_KEY,
    input,
    "Runtime rate limit and timeout settings.",
  );
  await syncRateLimitSettingToKv(c.env.CONFIG, input);
  await audit(c, currentAdminId(c), "settings.rate_limits.update", "system", "rate_limits", input);
  return jsonOk(c, input);
});

adminRoutes.get("/settings/deploy-limits", async (c) => {
  const limits = await readDeployLimitsSetting(c);
  return jsonOk(c, limits);
});

adminRoutes.put("/settings/deploy-limits", jsonValidator(deployLimitsSchema), async (c) => {
  const input = c.req.valid("json");
  await writeSystemSetting(c, DEPLOY_LIMITS_SETTING_KEY, input, DEPLOY_LIMITS_SETTING_DESCRIPTION);
  await c.env.CONFIG.put(DEPLOY_LIMITS_SETTING_KEY, JSON.stringify(input));
  await audit(
    c,
    currentAdminId(c),
    "settings.deploy_limits.update",
    "system",
    DEPLOY_LIMITS_SETTING_KEY,
    input,
  );
  return jsonOk(c, input);
});

adminRoutes.get("/settings/registration", async (c) => {
  return jsonOk(c, await readRegistrationSetting(c));
});

adminRoutes.put("/settings/registration", jsonValidator(registrationSchema), async (c) => {
  const input = c.req.valid("json");
  await writeSystemSetting(
    c,
    REGISTRATION_SETTING_KEY,
    input,
    "User registration availability settings.",
  );
  await syncRegistrationSettingToKv(c.env.CONFIG, input);
  await audit(
    c,
    currentAdminId(c),
    "settings.registration.update",
    "system",
    "registration",
    input,
  );
  return jsonOk(c, input);
});

adminRoutes.get("/settings/discord-invite", async (c) => {
  return jsonOk(c, await readDiscordInviteSetting(c));
});

adminRoutes.put("/settings/discord-invite", jsonValidator(discordInviteSchema), async (c) => {
  const input = c.req.valid("json");
  const value = { url: input.url ?? null };
  await writeSystemSetting(c, DISCORD_INVITE_SETTING_KEY, value, "Web Discord invite settings.");
  await c.env.CONFIG.put(DISCORD_INVITE_SETTING_KEY, JSON.stringify(value));
  await audit(
    c,
    currentAdminId(c),
    "settings.discord_invite.update",
    "system",
    DISCORD_INVITE_SETTING_KEY,
    value,
  );
  return jsonOk(c, value);
});

adminRoutes.get("/settings/community-entry", async (c) => {
  return jsonOk(c, await readCommunityEntrySetting(c));
});

adminRoutes.put("/settings/community-entry", jsonValidator(communityEntrySchema), async (c) => {
  const input = c.req.valid("json");
  const discordValue = { url: input.discord_invite_url ?? null };
  const qqValue = { url: input.qq_group_url ?? null };
  await Promise.all([
    writeSystemSetting(c, DISCORD_INVITE_SETTING_KEY, discordValue, "Web Discord invite settings."),
    writeSystemSetting(c, QQ_GROUP_SETTING_KEY, qqValue, "Web QQ group settings."),
    c.env.CONFIG.put(DISCORD_INVITE_SETTING_KEY, JSON.stringify(discordValue)),
    c.env.CONFIG.put(QQ_GROUP_SETTING_KEY, JSON.stringify(qqValue)),
  ]);
  const value = {
    discord_invite_url: discordValue.url,
    qq_group_url: qqValue.url,
  };
  await audit(
    c,
    currentAdminId(c),
    "settings.community_entry.update",
    "system",
    "community-entry",
    value,
  );
  return jsonOk(c, value);
});

async function readMaintenanceSetting(c: AppContext) {
  return readSystemSettingOrDefault(
    c,
    MAINTENANCE_SETTING_KEY,
    maintenanceSchema,
    DEFAULT_MAINTENANCE_SETTINGS,
  );
}

async function readDiscordInviteSetting(c: AppContext) {
  const value = await readSystemSettingOrDefault(
    c,
    DISCORD_INVITE_SETTING_KEY,
    discordInviteSchema,
    DEFAULT_DISCORD_INVITE_SETTINGS,
  );
  return value ?? DEFAULT_DISCORD_INVITE_SETTINGS;
}

async function readQqGroupSetting(c: AppContext) {
  const value = await readSystemSettingOrDefault(
    c,
    QQ_GROUP_SETTING_KEY,
    discordInviteSchema,
    DEFAULT_QQ_GROUP_SETTINGS,
  );
  return value ?? DEFAULT_QQ_GROUP_SETTINGS;
}

async function readCommunityEntrySetting(c: AppContext) {
  const [discord, qq] = await Promise.all([readDiscordInviteSetting(c), readQqGroupSetting(c)]);
  return {
    discord_invite_url: discord.url ?? null,
    qq_group_url: qq.url ?? null,
  };
}

async function readRateLimitSetting(c: AppContext) {
  return readSystemSettingOrDefault(
    c,
    RATE_LIMITS_SETTING_KEY,
    rateLimitSchema,
    DEFAULT_RATE_LIMIT_SETTINGS,
  );
}

async function readRegistrationSetting(c: AppContext) {
  return readSystemSettingOrDefault(
    c,
    REGISTRATION_SETTING_KEY,
    registrationSchema,
    DEFAULT_REGISTRATION_SETTINGS,
  );
}

async function readDeployLimitsSetting(c: AppContext) {
  const limits = await readSystemSetting(c, DEPLOY_LIMITS_SETTING_KEY, deployLimitsSchema, null);
  if (!limits) {
    throw new VnextError("INTERNAL_ERROR", "Deploy limits are not configured.", {
      setting_key: DEPLOY_LIMITS_SETTING_KEY,
    });
  }
  return limits;
}

async function readSystemSettingOrDefault<T>(
  c: AppContext,
  key: string,
  schema: z.ZodType<T>,
  fallback: T,
): Promise<T> {
  const value = await readSystemSetting(c, key, schema, fallback);
  return value ?? fallback;
}

async function readSystemSetting<T>(
  c: AppContext,
  key: string,
  schema: z.ZodType<T>,
  fallback: T | null,
): Promise<T | null> {
  const [row] = await createDb(c.env)
    .select({ valueJson: systemSettings.valueJson })
    .from(systemSettings)
    .where(eq(systemSettings.key, key))
    .limit(1);
  const parsed = schema.safeParse(row?.valueJson);
  if (!parsed.success) {
    return fallback;
  }
  return parsed.data;
}

async function writeSystemSetting<T>(c: AppContext, key: string, value: T, description: string) {
  const now = new Date();
  await createDb(c.env)
    .insert(systemSettings)
    .values({ key, valueJson: value, description, updatedAt: now })
    .onConflictDoUpdate({
      target: systemSettings.key,
      set: { valueJson: value, description, updatedAt: now },
    });
}

async function syncMaintenanceSettingToKv(
  kv: KVNamespace,
  value: z.infer<typeof maintenanceSchema>,
) {
  await Promise.all([
    kv.put(MAINTENANCE_SETTING_KEY, JSON.stringify(value)),
    kv.put("maintenance_mode", value.enabled ? "true" : "false"),
    kv.put("maintenance_retry_after_seconds", String(value.retry_after_seconds)),
  ]);
}

async function syncRateLimitSettingToKv(kv: KVNamespace, value: z.infer<typeof rateLimitSchema>) {
  await Promise.all([
    kv.put(RATE_LIMITS_SETTING_KEY, JSON.stringify(value)),
    kv.put("rate_limit_register", String(value.register_per_minute)),
    kv.put("rate_limit_login", String(value.login_per_minute)),
    kv.put("rate_limit_email_code", String(value.email_code_per_minute)),
    kv.put("email_code_per_day", String(value.email_code_per_day)),
    kv.put("email_code_validity_minutes", String(value.email_code_validity_minutes)),
    kv.put("rate_limit_deploy", String(value.deploy_per_minute)),
    kv.put("order_payment_timeout_minutes", String(value.order_payment_timeout_minutes)),
  ]);
}

async function syncRegistrationSettingToKv(
  kv: KVNamespace,
  value: z.infer<typeof registrationSchema>,
) {
  await Promise.all([
    kv.put(REGISTRATION_SETTING_KEY, JSON.stringify(value)),
    kv.put("registration_enabled", value.enabled ? "true" : "false"),
  ]);
}

function pagination(c: AppContext) {
  const page = positiveInt(c.req.query("page"), 1);
  const pageSize = Math.min(positiveInt(c.req.query("page_size"), 50), MAX_PAGE_SIZE);
  return {
    page,
    pageSize,
    limit: pageSize,
    offset: (page - 1) * pageSize,
  };
}

function positiveInt(value: string | undefined, fallback: number) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function currentAdminId(c: AppContext) {
  const admin = c.get("admin");
  if (!admin) {
    throw new VnextError("ADMIN_REQUIRED", "Admin session required.");
  }
  return admin.id;
}

function fixedMessageTemplateVariables(type: z.infer<typeof templateTypeSchema>) {
  return type === "project_delete" ? ["project_name"] : ["username", "plan_name", "expires_at"];
}

function formatDateYmd(date: Date) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function businessDateBoundary(value: string, boundary: "start" | "end") {
  const time = boundary === "start" ? "00:00:00.000" : "23:59:59.999";
  const date = new Date(`${value}T${time}+08:00`);
  if (Number.isNaN(date.getTime())) {
    throw new VnextError("VALIDATION_FAILED", "Invalid date filter.");
  }
  return date;
}

async function assertNoActiveMessageTemplateForType(
  db: ReturnType<typeof createDb>,
  type: z.infer<typeof templateTypeSchema>,
  exceptId?: string,
) {
  const filters = [eq(messageTemplates.type, type), eq(messageTemplates.status, "active")];
  if (exceptId) {
    filters.push(ne(messageTemplates.id, exceptId));
  }
  const [existing] = await db
    .select({ id: messageTemplates.id })
    .from(messageTemplates)
    .where(and(...filters))
    .limit(1);
  if (existing) {
    throw new VnextError(
      "MESSAGE_TEMPLATE_INVALID",
      "该业务项已有一个生效模板，请先停用后再启用。",
    );
  }
}

function maskApiKey(value: string) {
  if (value.length <= 8) {
    return "********";
  }
  return `${value.slice(0, 4)}********${value.slice(-4)}`;
}

function isMaskedApiKey(value: string) {
  return value.includes("********");
}

function toAiModelResponse(row: typeof aiModels.$inferSelect) {
  return {
    ...row,
    apiKey: maskApiKey(row.apiKey),
  };
}

function sanitizeAiModelPayload<T extends Record<string, unknown>>(payload: T) {
  return {
    ...payload,
    ...(typeof payload.api_key === "string" ? { api_key: maskApiKey(payload.api_key) } : {}),
  };
}

const AI_LOCALIZATION_MAX_OUTPUT_TOKENS = 5000;
const AI_LOCALIZATION_REPAIR_MAX_OUTPUT_TOKENS = 2000;
const AI_LOCALIZATION_SINGLE_LOCALE_MAX_OUTPUT_TOKENS = 500;

type LocalizedTemplateItem = {
  title_template: string;
  content_template: string;
};

type LocalizedTemplateItems = Record<MessageTemplateLocale, LocalizedTemplateItem>;

async function localizeMessageTemplateWithAi(
  model: typeof aiModels.$inferSelect,
  input: {
    sourceTitle: string;
    sourceContent: string;
    targetLocales: MessageTemplateLocale[];
    variables: string[];
  },
): Promise<Partial<LocalizedTemplateItems>> {
  const locales = [...new Set(input.targetLocales)];
  const sourceVariables = extractTemplateVariables(`${input.sourceTitle}\n${input.sourceContent}`);
  const { system, user } = buildLocalizationPrompt({ ...input, targetLocales: locales });
  const raw = await callLocalizationModel(
    model,
    system,
    user,
    AI_LOCALIZATION_MAX_OUTPUT_TOKENS,
    locales,
  );
  let parsed: unknown;
  try {
    parsed = parseLocalizationOutput(raw);
  } catch {
    logAiLocalization("batch_parse_failed", {
      provider: model.provider,
      model: model.model,
      locales,
      raw_length: raw.length,
    });
    const repair = buildLocalizationRepairPrompt({
      ...input,
      targetLocales: locales,
      invalidOutput: raw,
    });
    const repairedRaw = await callLocalizationModel(
      model,
      repair.system,
      repair.user,
      AI_LOCALIZATION_REPAIR_MAX_OUTPUT_TOKENS,
      locales,
    );
    parsed = parseLocalizationOutput(repairedRaw);
  }
  const collected = collectLocalizationOutput(parsed, locales, sourceVariables);
  if (collected.issues.length > 0) {
    logAiLocalization("batch_validation_failed", {
      provider: model.provider,
      model: model.model,
      locales,
      returned_keys: collected.keys,
      issues: collected.issues,
    });
  }
  const result: Partial<LocalizedTemplateItems> = { ...collected.items };
  const repairLocales = [...new Set(collected.issues.map((issue) => issue.locale))];
  for (const locale of repairLocales) {
    const single = buildLocalizationPrompt({ ...input, targetLocales: [locale] });
    const singleRaw = await callLocalizationModel(
      model,
      single.system,
      single.user,
      AI_LOCALIZATION_SINGLE_LOCALE_MAX_OUTPUT_TOKENS,
      [locale],
    );
    let singleParsed: unknown;
    try {
      singleParsed = parseLocalizationOutput(singleRaw);
    } catch {
      logAiLocalization("single_locale_parse_failed", {
        provider: model.provider,
        model: model.model,
        locale,
        raw_length: singleRaw.length,
      });
      continue;
    }
    const singleCollected = collectLocalizationOutput(singleParsed, [locale], sourceVariables);
    if (singleCollected.issues.length > 0) {
      logAiLocalization("single_locale_validation_failed", {
        provider: model.provider,
        model: model.model,
        locale,
        returned_keys: singleCollected.keys,
        issues: singleCollected.issues,
      });
      continue;
    }
    Object.assign(result, singleCollected.items);
  }
  return validateCompleteLocalizationOutput(result, locales, sourceVariables);
}

function logAiLocalization(event: string, data: Record<string, unknown>) {
  console.warn("[ai_localization]", JSON.stringify({ event, ...data }));
}

function buildLocalizationPrompt(input: {
  sourceTitle: string;
  sourceContent: string;
  targetLocales: MessageTemplateLocale[];
  variables: string[];
}) {
  const localeNames: Record<MessageTemplateLocale, string> = {
    "zh-CN": "Simplified Chinese",
    en: "English",
    "zh-TW": "Traditional Chinese",
    ja: "Japanese",
    ko: "Korean",
  };
  const shape = `{${input.targetLocales
    .map((locale) => `"${locale}":{"title_template":"","content_template":""}`)
    .join(",")}}`;
  return {
    system:
      "You localize notification templates and must return exactly one complete JSON object. The response must include every requested locale key, including the source language. Use only the exact locale keys requested. Do not omit zh-CN. No markdown, code fences, comments, or prose. Preserve #variable_name# placeholders exactly. Do not rename or translate placeholders. Keep wording concise.",
    user: [
      `Locales: ${input.targetLocales.map((l) => `${l}=${localeNames[l]}`).join(";")}`,
      `You must return all exact top-level keys: ${input.targetLocales.join(",")}`,
      "Each locale object must contain both string fields: title_template and content_template.",
      "For the source language, still return a complete title_template and content_template instead of omitting it.",
      `Placeholders to preserve exactly if present: ${input.variables.map((v) => `#${v}#`).join(",") || "none"}`,
      `Title: ${input.sourceTitle}`,
      `Content: ${input.sourceContent}`,
      `Return exactly this JSON shape with real localized strings: ${shape}`,
    ].join("\n"),
  };
}

function buildLocalizationRepairPrompt(input: {
  sourceTitle: string;
  sourceContent: string;
  targetLocales: MessageTemplateLocale[];
  variables: string[];
  invalidOutput: string;
}) {
  const shape = `{${input.targetLocales
    .map((locale) => `"${locale}":{"title_template":"","content_template":""}`)
    .join(",")}}`;
  return {
    system:
      "Repair the previous localization output into exactly one complete JSON object. The response must include every requested locale key, including zh-CN. Use only the exact locale keys requested. No markdown, comments, or prose. Preserve #variable_name# placeholders exactly.",
    user: [
      `Required JSON shape: ${shape}`,
      `Required exact top-level keys, all mandatory: ${input.targetLocales.join(",")}`,
      "Each locale object must contain both string fields: title_template and content_template.",
      "For the source language, still return a complete title_template and content_template instead of omitting it.",
      `Placeholders that must appear where present in the source: ${input.variables.map((v) => `#${v}#`).join(",") || "none"}`,
      `Source title: ${input.sourceTitle}`,
      `Source content: ${input.sourceContent}`,
      "Invalid output to repair:",
      input.invalidOutput.slice(0, 5000),
    ].join("\n"),
  };
}

async function callOpenAICompatible(
  model: typeof aiModels.$inferSelect,
  system: string,
  user: string,
  maxTokens: number,
  responseFormat: Record<string, unknown>,
) {
  const response = await fetch(aiEndpoint(model.baseUrl, "/chat/completions"), {
    method: "POST",
    headers: {
      authorization: `Bearer ${model.apiKey}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model: model.model,
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
      temperature: 0,
      max_tokens: maxTokens,
      response_format: responseFormat,
    }),
  });
  const body = await response.json().catch(() => null);
  if (!response.ok)
    throw new VnextError("AI_MODEL_REQUEST_FAILED", "AI 模型请求失败，请检查模型配置。");
  const choices = readRecord(body).choices;
  const first = Array.isArray(choices) ? readRecord(choices[0]) : {};
  const message = readRecord(first.message);
  if (typeof message.content !== "string") {
    throw new VnextError("AI_LOCALIZATION_INVALID_OUTPUT", "AI 未返回可用内容。");
  }
  return message.content;
}

async function callLocalizationModel(
  model: typeof aiModels.$inferSelect,
  system: string,
  user: string,
  maxTokens: number,
  locales: MessageTemplateLocale[],
) {
  if (model.provider === "anthropic") {
    return callAnthropicStructured(model, system, user, maxTokens, locales).catch(() =>
      callAnthropic(model, system, user, maxTokens),
    );
  }
  return callOpenAICompatible(
    model,
    system,
    user,
    maxTokens,
    buildOpenAIJsonSchemaResponseFormat(locales),
  ).catch(() => callOpenAICompatible(model, system, user, maxTokens, { type: "json_object" }));
}

function buildOpenAIJsonSchemaResponseFormat(locales: MessageTemplateLocale[]) {
  return {
    type: "json_schema",
    json_schema: {
      name: "message_template_localization",
      strict: true,
      schema: buildLocalizationJsonSchema(locales),
    },
  };
}

function buildLocalizationJsonSchema(locales: MessageTemplateLocale[]) {
  return {
    type: "object",
    additionalProperties: false,
    required: locales,
    properties: Object.fromEntries(
      locales.map((locale) => [
        locale,
        {
          type: "object",
          additionalProperties: false,
          required: ["title_template", "content_template"],
          properties: {
            title_template: { type: "string" },
            content_template: { type: "string" },
          },
        },
      ]),
    ),
  };
}

async function callAnthropic(
  model: typeof aiModels.$inferSelect,
  system: string,
  user: string,
  maxTokens: number,
) {
  const response = await fetch(aiEndpoint(model.baseUrl, "/v1/messages"), {
    method: "POST",
    headers: {
      "x-api-key": model.apiKey,
      "anthropic-version": "2023-06-01",
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model: model.model,
      system,
      messages: [{ role: "user", content: user }],
      temperature: 0,
      max_tokens: maxTokens,
    }),
  });
  const body = await response.json().catch(() => null);
  if (!response.ok)
    throw new VnextError("AI_MODEL_REQUEST_FAILED", "AI 模型请求失败，请检查模型配置。");
  const content = readRecord(body).content;
  if (!Array.isArray(content)) {
    throw new VnextError("AI_LOCALIZATION_INVALID_OUTPUT", "AI 未返回可用内容。");
  }
  return content
    .map((part) => readRecord(part).text)
    .filter((text): text is string => typeof text === "string")
    .join("");
}

async function callAnthropicStructured(
  model: typeof aiModels.$inferSelect,
  system: string,
  user: string,
  maxTokens: number,
  locales: MessageTemplateLocale[],
) {
  const toolName = "set_localized_templates";
  const response = await fetch(aiEndpoint(model.baseUrl, "/v1/messages"), {
    method: "POST",
    headers: {
      "x-api-key": model.apiKey,
      "anthropic-version": "2023-06-01",
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model: model.model,
      system,
      messages: [{ role: "user", content: user }],
      temperature: 0,
      max_tokens: maxTokens,
      tools: [
        {
          name: toolName,
          description: "Return localized notification templates using exact locale keys.",
          input_schema: buildLocalizationJsonSchema(locales),
        },
      ],
      tool_choice: { type: "tool", name: toolName },
    }),
  });
  const body = await response.json().catch(() => null);
  if (!response.ok)
    throw new VnextError("AI_MODEL_REQUEST_FAILED", "AI 模型请求失败，请检查模型配置。");
  const content = readRecord(body).content;
  if (!Array.isArray(content)) {
    throw new VnextError("AI_LOCALIZATION_INVALID_OUTPUT", "AI 未返回可用内容。");
  }
  const toolUse = content
    .map((part) => readRecord(part))
    .find((part) => part.type === "tool_use" && part.name === toolName);
  if (!toolUse) {
    throw new VnextError("AI_LOCALIZATION_INVALID_OUTPUT", "AI 未返回结构化内容。");
  }
  return JSON.stringify(readRecord(toolUse.input));
}

function aiEndpoint(baseUrl: string, path: string) {
  const clean = baseUrl.replace(/\/+$/, "");
  if (path.startsWith("/v1/") && clean.endsWith("/v1")) {
    return `${clean}${path.slice(3)}`;
  }
  return clean.endsWith(path) ? clean : `${clean}${path}`;
}

function parseLocalizationOutput(raw: string) {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start >= 0 && end > start) {
    const candidate = raw.slice(start, end + 1);
    const parsed = tryParseJson(candidate) ?? tryParseJson(cleanJsonCandidate(candidate));
    if (parsed !== undefined) {
      return parsed;
    }
  }
  throw new VnextError("AI_LOCALIZATION_INVALID_OUTPUT", "AI 返回内容不是有效 JSON。");
}

function tryParseJson(value: string) {
  try {
    return JSON.parse(value);
  } catch {
    return undefined;
  }
}

function cleanJsonCandidate(value: string) {
  return value.replace(/,\s*([}\]])/g, "$1");
}

type LocalizationIssue = {
  locale: MessageTemplateLocale;
  reason: "missing_content" | "missing_variable";
  variable?: string;
};

function collectLocalizationOutput(
  value: unknown,
  locales: MessageTemplateLocale[],
  sourceVariables: Set<string>,
): { items: Partial<LocalizedTemplateItems>; issues: LocalizationIssue[]; keys: string[] } {
  const parsedRoot = readRecord(value);
  const root =
    Object.keys(readRecord(parsedRoot.items)).length > 0
      ? readRecord(parsedRoot.items)
      : parsedRoot;
  const result: Partial<LocalizedTemplateItems> = {};
  const issues: LocalizationIssue[] = [];
  for (const locale of locales) {
    const item = readRecord(readLocaleValue(root, locale));
    const title =
      typeof item.title_template === "string"
        ? item.title_template
        : typeof item.title === "string"
          ? item.title
          : "";
    const content =
      typeof item.content_template === "string"
        ? item.content_template
        : typeof item.content === "string"
          ? item.content
          : "";
    if (!title || !content) {
      issues.push({ locale, reason: "missing_content" });
      continue;
    }
    const text = `${title}\n${content}`;
    const outputVariables = extractTemplateVariables(text);
    const missingVariable = [...sourceVariables].find((variable) => !outputVariables.has(variable));
    if (missingVariable) {
      issues.push({ locale, reason: "missing_variable", variable: missingVariable });
      continue;
    }
    result[locale] = {
      title_template: title.slice(0, 500),
      content_template: content.slice(0, 500),
    };
  }
  return { items: result, issues, keys: Object.keys(root) };
}

function validateCompleteLocalizationOutput(
  value: Partial<LocalizedTemplateItems>,
  locales: MessageTemplateLocale[],
  sourceVariables: Set<string>,
): Partial<LocalizedTemplateItems> {
  const collected = collectLocalizationOutput(value, locales, sourceVariables);
  const issue = collected.issues[0];
  if (issue?.reason === "missing_content") {
    throw new VnextError(
      "AI_LOCALIZATION_INVALID_OUTPUT",
      `AI 返回内容缺少 ${issue.locale} 的标题或正文。`,
    );
  }
  if (issue?.reason === "missing_variable") {
    throw new VnextError(
      "AI_LOCALIZATION_INVALID_OUTPUT",
      `AI 返回内容丢失变量 #${issue.variable}#。`,
    );
  }
  return collected.items;
}

function readLocaleValue(root: Record<string, unknown>, locale: MessageTemplateLocale) {
  if (root[locale]) return root[locale];
  const aliases: Record<MessageTemplateLocale, string[]> = {
    "zh-CN": ["zh_CN", "zh-Hans", "zh_Hans", "zh", "cn", "simplified_chinese", "simplifiedChinese"],
    en: ["en-US", "en_US", "english"],
    "zh-TW": ["zh_TW", "zh-Hant", "zh_Hant", "tw", "traditional_chinese", "traditionalChinese"],
    ja: ["jp", "ja-JP", "ja_JP", "japanese"],
    ko: ["kr", "ko-KR", "ko_KR", "korean"],
  };
  for (const alias of aliases[locale]) {
    if (root[alias]) return root[alias];
  }
  const normalizedLocale = normalizeLocaleKey(locale);
  const matchedKey = Object.keys(root).find((key) => normalizeLocaleKey(key) === normalizedLocale);
  return matchedKey ? root[matchedKey] : undefined;
}

function normalizeLocaleKey(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function extractTemplateVariables(value: string) {
  const variables = new Set<string>();
  for (const match of value.matchAll(/#([a-zA-Z0-9_]+)#/g)) {
    variables.add(match[1]);
  }
  return variables;
}

function readRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

async function readOptionalJson<T extends z.ZodTypeAny>(
  c: AppContext,
  schema: T,
  fallback: z.infer<T>,
): Promise<z.infer<T>> {
  const raw = await c.req.text();
  if (!raw.trim()) {
    return fallback;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new VnextError("VALIDATION_FAILED", "Invalid request body.");
  }
  const result = schema.safeParse(parsed);
  if (!result.success) {
    throw new VnextError("VALIDATION_FAILED", "Invalid request body.", {
      issues: result.error.issues,
    });
  }
  return result.data;
}

function toMessageTemplateResponse(row: typeof messageTemplates.$inferSelect) {
  return {
    ...row,
    titleTemplate: safeJsonParse(row.titleTemplate),
    contentTemplate: safeJsonParse(row.contentTemplate),
    variables: [...parseVariables(row.variablesJson)],
  };
}

function toPaymentChannelResponse(
  channel: Awaited<ReturnType<typeof listPaymentChannels>>[number],
) {
  const config = channel.config;
  return {
    id: channel.id,
    provider: channel.provider,
    name: channel.name,
    enabled: channel.enabled,
    isDefault: channel.isDefault,
    payCurrency: channel.payCurrency,
    supportedMethods: channel.supportedMethods,
    sortOrder: channel.sortOrder,
    config: {
      ...config,
      api_key: undefined,
      key: undefined,
      webhook_secret: undefined,
      api_key_configured: Boolean(config.api_key),
      key_configured: Boolean(config.key),
      webhook_secret_configured: Boolean(config.webhook_secret),
    },
    createdAt: channel.createdAt,
    updatedAt: channel.updatedAt,
  };
}

function mergePaymentChannelConfig(
  existing: PaymentChannelConfig,
  input: PaymentChannelConfig | undefined,
): PaymentChannelConfig {
  if (!input) return existing;
  const merged: PaymentChannelConfig = { ...existing, ...input };
  if (input.api_key === "") merged.api_key = existing.api_key;
  if (input.key === "") merged.key = existing.key;
  if (input.webhook_secret === "") merged.webhook_secret = existing.webhook_secret;
  return merged;
}

async function requireMessageTemplateTarget(db: ReturnType<typeof createDb>, templateId: string) {
  const [template] = await db
    .select()
    .from(messageTemplates)
    .where(eq(messageTemplates.id, templateId))
    .limit(1);
  if (!template) {
    throw new VnextError("NOT_FOUND", "Message template not found.");
  }
  return template;
}

async function requireMessageTarget(db: ReturnType<typeof createDb>, messageId: string) {
  const [message] = await db
    .select({ id: messages.id })
    .from(messages)
    .where(and(eq(messages.id, messageId), ne(messages.status, "deleted")))
    .limit(1);
  if (!message) {
    throw new VnextError("NOT_FOUND", "Message not found.");
  }
}

async function sendOperationTemplateMessage(
  c: AppContext,
  input: {
    userId: string;
    type: "project_delete" | "plan_change";
    variables: Record<string, unknown>;
    metadata: Record<string, unknown>;
  },
) {
  const db = createDb(c.env);
  const [template] = await db
    .select()
    .from(messageTemplates)
    .where(and(eq(messageTemplates.type, input.type), eq(messageTemplates.status, "active")))
    .limit(1);
  if (!template) return; // silently skip if no active template
  await sendTemplateMessage(db, {
    templateId: template.id,
    userId: input.userId,
    variables: input.variables,
    senderAdminUserId: currentAdminId(c),
    metadata: input.metadata,
  });
}

function toPlanUpdate(input: z.infer<typeof updatePlanConfigSchema>) {
  return {
    // name 和 description 已废弃，不再更新
    priceCents: input.price_cents,
    yearlyPriceCents: input.yearly_price_cents,
    originalPriceCents: input.original_price_cents,
    originalYearlyPriceCents: input.original_yearly_price_cents,
    promoPriceCents: input.promo_price_cents === null ? 0 : input.promo_price_cents,
    promoYearlyPriceCents:
      input.promo_yearly_price_cents === null ? 0 : input.promo_yearly_price_cents,
    promoActive: input.promo_active,
    promoEndsAt: input.promo_ends_at ? new Date(input.promo_ends_at) : undefined,
    currency: input.currency,
    billingPeriod: input.billing_period,
    projectLimit: input.project_limit,
    deploysPerDay: input.deploys_per_day,
    uploadMaxBytes: input.upload_max_bytes,
    deploymentKeepCount: input.deployment_keep_count,
    logsRetentionDays: input.logs_retention_days,
    allowRollback: input.allow_rollback,
    allowCustomSubdomain: input.allow_custom_subdomain,
    allowCustomDomain: input.allow_custom_domain,
    allowPasswordAccess: input.allow_password_access,
    showAttributionBadge: input.show_attribution_badge,
    sortOrder: input.sort_order,
  };
}

async function requireAdminUserTarget(db: ReturnType<typeof createDb>, userId: string) {
  const [user] = await db.select({ id: users.id }).from(users).where(eq(users.id, userId)).limit(1);
  if (!user) {
    throw new VnextError("NOT_FOUND", "User not found.");
  }
}

async function requireRedeemCodeTarget(db: ReturnType<typeof createDb>, redeemCodeId: string) {
  const [redeemCode] = await db
    .select()
    .from(redeemCodes)
    .where(eq(redeemCodes.id, redeemCodeId))
    .limit(1);
  if (!redeemCode) {
    throw new VnextError("NOT_FOUND", "Redeem code not found.");
  }
  return redeemCode;
}

async function generateUniqueRedeemCode(
  db: ReturnType<typeof createDb>,
  alphabet: string,
  generatedCodes: Set<string>,
): Promise<string> {
  for (let attempt = 0; attempt < 10; attempt++) {
    const bytes = new Uint8Array(6);
    crypto.getRandomValues(bytes);
    const code = Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
    if (generatedCodes.has(code)) {
      continue;
    }
    const [existing] = await db
      .select({ id: redeemCodes.id })
      .from(redeemCodes)
      .where(eq(redeemCodes.code, code))
      .limit(1);
    if (!existing) {
      return code;
    }
  }
  throw new VnextError("INTERNAL_ERROR", "Failed to generate unique redeem code.");
}

function safeJsonParse<T>(value: string | null | undefined): T | null {
  if (!value) return null;
  try {
    return JSON.parse(value) as T;
  } catch {
    return null;
  }
}

function normalizeMessageTextForAdmin(value: string) {
  const parsed = safeJsonParse<unknown>(value);
  return normalizeLocalizedStringRecord(parsed ?? value);
}

function normalizeLocalizedStringRecord(value: unknown): string | Record<string, string> {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (!value || typeof value !== "object" || Array.isArray(value)) return "";
  const record = value as Record<string, unknown>;
  const result: Record<string, string> = {};
  for (const locale of MESSAGE_TEMPLATE_LOCALES) {
    result[locale] = readLocalizedString(record[locale]);
  }
  if (Object.values(result).some((item) => item.trim())) {
    return result;
  }
  return readLocalizedString(value);
}

function readLocalizedString(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (!value || typeof value !== "object") return "";
  if (Array.isArray(value)) {
    for (const item of value) {
      const text = readLocalizedString(item);
      if (text.trim()) return text;
    }
    return "";
  }
  for (const item of Object.values(value)) {
    const text = readLocalizedString(item);
    if (text.trim()) return text;
  }
  return "";
}

async function requireAnnouncementTarget(db: ReturnType<typeof createDb>, announcementId: string) {
  const [announcement] = await db
    .select({ id: announcements.id })
    .from(announcements)
    .where(eq(announcements.id, announcementId))
    .limit(1);
  if (!announcement) {
    throw new VnextError("NOT_FOUND", "Announcement not found.");
  }
}

async function audit(
  c: AppContext,
  adminUserId: string,
  action: string,
  targetType: string,
  targetId: string,
  payload: Record<string, unknown>,
) {
  await createDb(c.env)
    .insert(adminAuditLogs)
    .values({
      id: createId("audit"),
      adminUserId,
      action,
      targetType,
      targetId,
      payloadJson: payload,
      ip: clientIp(c),
      createdAt: new Date(),
    });
}
