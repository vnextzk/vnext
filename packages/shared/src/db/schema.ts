import { and, eq, not } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

const timestamps = {
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
};

const jsonText = (name: string) => text(name, { mode: "json" });

export const users = sqliteTable(
  "users",
  {
    id: text("id").primaryKey(),
    username: text("username").notNull(),
    passwordHash: text("password_hash").notNull(),
    email: text("email").notNull(),
    emailVerifiedAt: integer("email_verified_at", { mode: "timestamp_ms" }),
    agreedTermsAt: integer("agreed_terms_at", { mode: "timestamp_ms" }),
    agreedTermsVersion: text("agreed_terms_version"),
    planId: text("plan_id").notNull().default("plan_free"),
    plan: text("plan").notNull().default("free"),
    planExpiresAt: integer("plan_expires_at", { mode: "timestamp_ms" }),
    creemSubscriptionId: text("creem_subscription_id"),
    status: text("status").notNull().default("active"),
    cliToken: text("cli_token"),
    tokenResetAt: integer("token_reset_at", { mode: "timestamp_ms" }),
    tokenLastUsedAt: integer("token_last_used_at", { mode: "timestamp_ms" }),
    lastActiveAt: integer("last_active_at", { mode: "timestamp_ms" }),
    ...timestamps,
  },
  (table) => ({
    usernameUnique: uniqueIndex("uniq_users_username").on(table.username),
    emailUnique: uniqueIndex("uniq_users_email").on(table.email),
    tokenUnique: uniqueIndex("uniq_users_cli_token").on(table.cliToken),
    statusIdx: index("idx_users_status").on(table.status),
    lastActiveIdx: index("idx_users_last_active").on(table.lastActiveAt),
  }),
);

export const plans = sqliteTable(
  "plans",
  {
    id: text("id").primaryKey(),
    code: text("code").notNull(),
    name: text("name").notNull(),
    // description 和 currency 字段已废弃，保留列但不使用
    // currency: text("currency").notNull().default("USD"),
    priceCents: integer("price_cents").notNull().default(0),
    yearlyPriceCents: integer("yearly_price_cents").notNull().default(0),
    originalPriceCents: integer("original_price_cents").notNull().default(0),
    originalYearlyPriceCents: integer("original_yearly_price_cents").notNull().default(0),
    // promoPriceCents 和 promoYearlyPriceCents 已废弃，保留列但不使用
    // promoPriceCents: integer("promo_price_cents").notNull().default(0),
    // promoYearlyPriceCents: integer("promo_yearly_price_cents").notNull().default(0),
    promoActive: integer("promo_active", { mode: "boolean" }).notNull().default(false),
    promoEndsAt: integer("promo_ends_at", { mode: "timestamp_ms" }),
    // currency 字段已废弃，保留列但不使用
    currency: text("currency").notNull().default("USD"),
    billingPeriod: text("billing_period").notNull().default("none"),
    projectLimit: integer("project_limit").notNull(),
    deploysPerDay: integer("deploys_per_day").notNull(),
    uploadMaxBytes: integer("upload_max_bytes").notNull(),
    unpackedMaxBytes: integer("unpacked_max_bytes").notNull(),
    maxFileCount: integer("max_file_count").notNull(),
    maxSingleFileBytes: integer("max_single_file_bytes").notNull(),
    deploymentKeepCount: integer("deployment_keep_count").notNull(),
    logsRetentionDays: integer("logs_retention_days").notNull(),
    allowRollback: integer("allow_rollback", { mode: "boolean" }).notNull().default(false),
    allowCustomSubdomain: integer("allow_custom_subdomain", { mode: "boolean" })
      .notNull()
      .default(false),
    allowCustomDomain: integer("allow_custom_domain", { mode: "boolean" }).notNull().default(false),
    allowPasswordAccess: integer("allow_password_access", { mode: "boolean" })
      .notNull()
      .default(false),
    showAttributionBadge: integer("show_attribution_badge", { mode: "boolean" })
      .notNull()
      .default(true),
    sortOrder: integer("sort_order").notNull().default(0),
    ...timestamps,
  },
  (table) => ({
    codeUnique: uniqueIndex("uniq_plans_code").on(table.code),
    sortIdx: index("idx_plans_sort").on(table.sortOrder),
  }),
);

export const sessions = sqliteTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    sessionHash: text("session_hash").notNull(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    revokedAt: integer("revoked_at", { mode: "timestamp_ms" }),
    ip: text("ip"),
    userAgent: text("user_agent"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    lastSeenAt: integer("last_seen_at", { mode: "timestamp_ms" }),
  },
  (table) => ({
    hashUnique: uniqueIndex("uniq_sessions_hash").on(table.sessionHash),
    userIdx: index("idx_sessions_user_id").on(table.userId),
    expiresIdx: index("idx_sessions_expires_at").on(table.expiresAt),
  }),
);

export const cliDeviceAuthorizations = sqliteTable(
  "cli_device_authorizations",
  {
    id: text("id").primaryKey(),
    deviceCode: text("device_code").notNull(),
    userCode: text("user_code").notNull(),
    status: text("status").notNull().default("pending"),
    clientName: text("client_name"),
    approvedByUserId: text("approved_by_user_id"),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    approvedAt: integer("approved_at", { mode: "timestamp_ms" }),
    lastPolledAt: integer("last_polled_at", { mode: "timestamp_ms" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => ({
    deviceCodeUnique: uniqueIndex("uniq_cli_device_auth_device_code").on(table.deviceCode),
    userCodeUnique: uniqueIndex("uniq_cli_device_auth_user_code").on(table.userCode),
    statusExpiresIdx: index("idx_cli_device_auth_status_expires").on(table.status, table.expiresAt),
  }),
);

export const oauthAccounts = sqliteTable(
  "oauth_accounts",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    provider: text("provider").notNull(),
    providerUserId: text("provider_user_id").notNull(),
    email: text("email"),
    emailVerified: integer("email_verified", { mode: "boolean" }).notNull().default(false),
    ...timestamps,
  },
  (table) => ({
    userIdx: index("idx_oauth_accounts_user_id").on(table.userId),
    providerUserUnique: uniqueIndex("uniq_oauth_accounts_provider_user").on(
      table.provider,
      table.providerUserId,
    ),
  }),
);

export const emailCodes = sqliteTable(
  "email_codes",
  {
    id: text("id").primaryKey(),
    email: text("email").notNull(),
    scene: text("scene").notNull(),
    codeHash: text("code_hash").notNull(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    consumedAt: integer("consumed_at", { mode: "timestamp_ms" }),
    ip: text("ip"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => ({
    emailSceneIdx: index("idx_email_codes_email_scene").on(table.email, table.scene),
    expiresIdx: index("idx_email_codes_expires_at").on(table.expiresAt),
  }),
);

export const emailSendLogs = sqliteTable(
  "email_send_logs",
  {
    id: text("id").primaryKey(),
    email: text("email").notNull(),
    scene: text("scene").notNull(),
    ip: text("ip"),
    provider: text("provider").notNull(),
    status: text("status").notNull(),
    errorCode: text("error_code"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => ({
    emailCreatedIdx: index("idx_email_logs_email_created").on(table.email, table.createdAt),
    ipCreatedIdx: index("idx_email_logs_ip_created").on(table.ip, table.createdAt),
  }),
);

export const pendingRegistrations = sqliteTable(
  "pending_registrations",
  {
    id: text("id").primaryKey(),
    username: text("username").notNull(),
    email: text("email").notNull(),
    passwordHash: text("password_hash").notNull(),
    agreedTermsAt: integer("agreed_terms_at", { mode: "timestamp_ms" }),
    agreedTermsVersion: text("agreed_terms_version"),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    consumedAt: integer("consumed_at", { mode: "timestamp_ms" }),
    ip: text("ip"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => ({
    emailIdx: index("idx_pending_registrations_email").on(table.email),
    usernameIdx: index("idx_pending_registrations_username").on(table.username),
    expiresIdx: index("idx_pending_registrations_expires_at").on(table.expiresAt),
  }),
);

export const projects = sqliteTable(
  "projects",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    name: text("name").notNull(),
    randomSubdomain: text("random_subdomain").notNull(),
    customSubdomain: text("custom_subdomain"),
    currentDeploymentId: text("current_deployment_id"),
    previousDeploymentId: text("previous_deployment_id"),
    status: text("status").notNull().default("pending"),
    routeStatus: text("route_status").notNull().default("pending"),
    deletedAt: integer("deleted_at", { mode: "timestamp_ms" }),
    isOnline: integer("is_online", { mode: "boolean" }).notNull().default(true),
    offlineAt: integer("offline_at", { mode: "timestamp_ms" }),
    accessPassword: text("access_password"),
    passwordEnabled: integer("password_enabled", { mode: "boolean" }).notNull().default(false),
    ...timestamps,
  },
  (table) => ({
    userIdx: index("idx_projects_user_id").on(table.userId),
    userNameUnique: uniqueIndex("uniq_projects_user_name").on(table.userId, table.name),
    randomSubdomainUnique: uniqueIndex("uniq_projects_random_subdomain").on(table.randomSubdomain),
    customSubdomainUnique: uniqueIndex("uniq_projects_custom_subdomain").on(table.customSubdomain),
    statusIdx: index("idx_projects_status").on(table.status),
  }),
);

export const deployments = sqliteTable(
  "deployments",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id").notNull(),
    userId: text("user_id").notNull(),
    status: text("status").notNull(),
    source: text("source").notNull(),
    sourceZipBucket: text("source_zip_bucket"),
    sourceZipKey: text("source_zip_key"),
    sourceZipSize: integer("source_zip_size"),
    sourceZipSha256: text("source_zip_sha256"),
    r2Bucket: text("r2_bucket"),
    r2Prefix: text("r2_prefix"),
    url: text("url"),
    autoStripRoot: text("auto_strip_root"),
    fileCount: integer("file_count"),
    unpackedSize: integer("unpacked_size"),
    errorCode: text("error_code"),
    errorMessage: text("error_message"),
    startedAt: integer("started_at", { mode: "timestamp_ms" }),
    finishedAt: integer("finished_at", { mode: "timestamp_ms" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => ({
    projectCreatedIdx: index("idx_deployments_project_created").on(
      table.projectId,
      table.createdAt,
    ),
    projectStatusIdx: index("idx_deployments_project_status").on(table.projectId, table.status),
    userCreatedIdx: index("idx_deployments_user_created").on(table.userId, table.createdAt),
  }),
);

export const deploymentMetrics = sqliteTable(
  "deployment_metrics",
  {
    deploymentId: text("deployment_id").primaryKey(),
    projectId: text("project_id").notNull(),
    userId: text("user_id").notNull(),
    status: text("status").notNull(),
    errorCode: text("error_code"),
    sourceBytes: integer("source_bytes"),
    fileCount: integer("file_count"),
    unpackedBytes: integer("unpacked_bytes"),
    queuedMs: integer("queued_ms").notNull().default(0),
    downloadMs: integer("download_ms").notNull().default(0),
    validateMs: integer("validate_ms").notNull().default(0),
    uploadMs: integer("upload_ms").notNull().default(0),
    routeSyncMs: integer("route_sync_ms").notNull().default(0),
    routeCheckMs: integer("route_check_ms").notNull().default(0),
    totalMs: integer("total_ms").notNull().default(0),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => ({
    projectCreatedIdx: index("idx_deployment_metrics_project_created").on(
      table.projectId,
      table.createdAt,
    ),
    statusCreatedIdx: index("idx_deployment_metrics_status_created").on(
      table.status,
      table.createdAt,
    ),
  }),
);

export const subdomainBindings = sqliteTable(
  "subdomain_bindings",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id").notNull(),
    userId: text("user_id").notNull(),
    subdomain: text("subdomain").notNull(),
    type: text("type").notNull(),
    status: text("status").notNull(),
    ...timestamps,
  },
  (table) => ({
    subdomainUnique: uniqueIndex("uniq_subdomain_bindings_subdomain").on(table.subdomain),
    projectIdx: index("idx_subdomain_bindings_project").on(table.projectId),
    userIdx: index("idx_subdomain_bindings_user").on(table.userId),
  }),
);

export const rollbackEvents = sqliteTable(
  "rollback_events",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id").notNull(),
    userId: text("user_id").notNull(),
    fromDeploymentId: text("from_deployment_id").notNull(),
    toDeploymentId: text("to_deployment_id").notNull(),
    status: text("status").notNull(),
    errorCode: text("error_code"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => ({
    projectCreatedIdx: index("idx_rollback_project_created").on(table.projectId, table.createdAt),
  }),
);

export const redeemCodes = sqliteTable(
  "redeem_codes",
  {
    id: text("id").primaryKey(),
    code: text("code").notNull(),
    plan: text("plan").notNull(),
    durationDays: integer("duration_days").notNull(),
    maxUses: integer("max_uses").notNull(),
    usedCount: integer("used_count").notNull().default(0),
    status: text("status").notNull().default("active"),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }),
    createdByAdminUserId: text("created_by_admin_user_id"),
    ...timestamps,
  },
  (table) => ({
    codeUnique: uniqueIndex("uniq_redeem_codes_code").on(table.code),
    statusIdx: index("idx_redeem_codes_status").on(table.status),
    expiresIdx: index("idx_redeem_codes_expires_at").on(table.expiresAt),
  }),
);

export const redeemCodeUses = sqliteTable(
  "redeem_code_uses",
  {
    id: text("id").primaryKey(),
    redeemCodeId: text("redeem_code_id").notNull(),
    userId: text("user_id").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => ({
    codeIdx: index("idx_redeem_uses_code").on(table.redeemCodeId),
    userIdx: index("idx_redeem_uses_user").on(table.userId),
    codeUserUnique: uniqueIndex("uniq_redeem_uses_code_user").on(table.redeemCodeId, table.userId),
  }),
);

export const orders = sqliteTable(
  "orders",
  {
    id: text("id").primaryKey(),
    outTradeNo: text("out_trade_no").notNull(),
    userId: text("user_id").notNull(),
    planId: text("plan_id").notNull(),
    plan: text("plan").notNull(),
    billingPeriod: text("billing_period").notNull().default("monthly"),
    durationDays: integer("duration_days").notNull(),
    amountCents: integer("amount_cents").notNull(),
    currency: text("currency").notNull().default("USD"),
    baseAmountCents: integer("base_amount_cents").notNull().default(0),
    baseCurrency: text("base_currency").notNull().default("USD"),
    payAmountCents: integer("pay_amount_cents").notNull().default(0),
    payCurrency: text("pay_currency").notNull().default("USD"),
    exchangeRate: text("exchange_rate").notNull().default("1"),
    provider: text("provider").notNull().default("zpay"),
    paymentType: text("payment_type").notNull(),
    status: text("status").notNull().default("pending"),
    providerOrderId: text("provider_order_id"),
    providerTradeNo: text("provider_trade_no"),
    payUrl: text("pay_url"),
    payUrl2: text("pay_url2"),
    qrCode: text("qr_code"),
    qrImage: text("qr_image"),
    paidAt: integer("paid_at", { mode: "timestamp_ms" }),
    closedAt: integer("closed_at", { mode: "timestamp_ms" }),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    rawResponseJson: jsonText("raw_response_json"),
    ...timestamps,
  },
  (table) => ({
    outTradeNoUnique: uniqueIndex("uniq_orders_out_trade_no").on(table.outTradeNo),
    userCreatedIdx: index("idx_orders_user_created").on(table.userId, table.createdAt),
    statusIdx: index("idx_orders_status").on(table.status),
    providerTradeIdx: index("idx_orders_provider_trade").on(table.providerTradeNo),
  }),
);

export const paymentEvents = sqliteTable(
  "payment_events",
  {
    id: text("id").primaryKey(),
    orderId: text("order_id").notNull(),
    provider: text("provider").notNull(),
    eventType: text("event_type").notNull(),
    providerTradeNo: text("provider_trade_no"),
    outTradeNo: text("out_trade_no"),
    status: text("status").notNull(),
    signatureValid: integer("signature_valid", { mode: "boolean" }).notNull().default(false),
    payloadJson: jsonText("payload_json").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => ({
    orderCreatedIdx: index("idx_payment_events_order_created").on(table.orderId, table.createdAt),
    outTradeNoIdx: index("idx_payment_events_out_trade_no").on(table.outTradeNo),
  }),
);

export const paymentChannels = sqliteTable(
  "payment_channels",
  {
    id: text("id").primaryKey(),
    provider: text("provider").notNull(),
    name: text("name").notNull(),
    enabled: integer("enabled", { mode: "boolean" }).notNull().default(false),
    isDefault: integer("is_default", { mode: "boolean" }).notNull().default(false),
    payCurrency: text("pay_currency").notNull(),
    supportedMethodsJson: jsonText("supported_methods_json").notNull(),
    configJson: jsonText("config_json").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    ...timestamps,
  },
  (table) => ({
    providerUnique: uniqueIndex("uniq_payment_channels_provider").on(table.provider),
    enabledSortIdx: index("idx_payment_channels_enabled_sort").on(table.enabled, table.sortOrder),
  }),
);

export const planEntitlementEvents = sqliteTable(
  "plan_entitlement_events",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    eventType: text("event_type").notNull(),
    sourceType: text("source_type").notNull(),
    sourceId: text("source_id").notNull(),
    fromPlan: text("from_plan").notNull(),
    toPlan: text("to_plan").notNull(),
    fromPlanExpiresAt: integer("from_plan_expires_at", { mode: "timestamp_ms" }),
    toPlanExpiresAt: integer("to_plan_expires_at", { mode: "timestamp_ms" }),
    payloadJson: jsonText("payload_json"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => ({
    userCreatedIdx: index("idx_plan_entitlement_events_user_created").on(
      table.userId,
      table.createdAt,
    ),
    sourceUnique: uniqueIndex("uniq_plan_entitlement_events_source").on(
      table.sourceType,
      table.sourceId,
      table.eventType,
    ),
  }),
);

export const adminUsers = sqliteTable(
  "admin_users",
  {
    id: text("id").primaryKey(),
    username: text("username").notNull(),
    passwordHash: text("password_hash").notNull(),
    status: text("status").notNull(),
    ...timestamps,
  },
  (table) => ({
    usernameUnique: uniqueIndex("uniq_admin_users_username").on(table.username),
  }),
);

export const adminSessions = sqliteTable(
  "admin_sessions",
  {
    id: text("id").primaryKey(),
    adminUserId: text("admin_user_id").notNull(),
    sessionHash: text("session_hash").notNull(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    revokedAt: integer("revoked_at", { mode: "timestamp_ms" }),
    ip: text("ip"),
    userAgent: text("user_agent"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    lastSeenAt: integer("last_seen_at", { mode: "timestamp_ms" }),
  },
  (table) => ({
    hashUnique: uniqueIndex("uniq_admin_sessions_hash").on(table.sessionHash),
    adminUserIdx: index("idx_admin_sessions_admin_user").on(table.adminUserId),
  }),
);

export const adminAuditLogs = sqliteTable(
  "admin_audit_logs",
  {
    id: text("id").primaryKey(),
    adminUserId: text("admin_user_id").notNull(),
    action: text("action").notNull(),
    targetType: text("target_type"),
    targetId: text("target_id"),
    payloadJson: jsonText("payload_json"),
    ip: text("ip"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => ({
    adminCreatedIdx: index("idx_admin_audit_admin_created").on(table.adminUserId, table.createdAt),
    targetIdx: index("idx_admin_audit_target").on(table.targetType, table.targetId),
  }),
);

export const auditEvents = sqliteTable(
  "audit_events",
  {
    id: text("id").primaryKey(),
    userId: text("user_id"),
    projectId: text("project_id"),
    eventType: text("event_type").notNull(),
    payloadJson: jsonText("payload_json"),
    ip: text("ip"),
    userAgent: text("user_agent"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => ({
    userCreatedIdx: index("idx_audit_user_created").on(table.userId, table.createdAt),
    projectCreatedIdx: index("idx_audit_project_created").on(table.projectId, table.createdAt),
  }),
);

export const systemSettings = sqliteTable("system_settings", {
  key: text("key").primaryKey(),
  valueJson: jsonText("value_json").notNull(),
  description: text("description"),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
});

export const metricSnapshots = sqliteTable(
  "metric_snapshots",
  {
    scope: text("scope").notNull(),
    key: text("key").notNull(),
    valueJson: jsonText("value_json").notNull(),
    computedAt: integer("computed_at", { mode: "timestamp_ms" }).notNull(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }),
    ...timestamps,
  },
  (table) => ({
    scopeKeyUnique: uniqueIndex("uniq_metric_snapshots_scope_key").on(table.scope, table.key),
    expiresIdx: index("idx_metric_snapshots_expires_at").on(table.expiresAt),
  }),
);

export const dailyProjectStats = sqliteTable(
  "daily_project_stats",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id").notNull(),
    date: text("date").notNull(),
    htmlPv: integer("html_pv").notNull().default(0),
    htmlUv: integer("html_uv").notNull().default(0),
    ...timestamps,
  },
  (table) => ({
    projectDateUnique: uniqueIndex("uniq_daily_stats_project_date").on(table.projectId, table.date),
    dateIdx: index("idx_daily_stats_date").on(table.date),
  }),
);

export const siteTraffic = sqliteTable(
  "site_traffic",
  {
    id: text("id").primaryKey(),
    domain: text("domain").notNull(),
    date: text("date").notNull(),
    pv: integer("pv").notNull().default(0),
    uv: integer("uv").notNull().default(0),
    uvBitmap: text("uv_bitmap").notNull().default(""),
    uvIps: text("uv_ips", { mode: "json" }).notNull().default("[]"),
    ...timestamps,
  },
  (table) => ({
    domainDateUnique: uniqueIndex("uniq_site_traffic_domain_date").on(table.domain, table.date),
    dateIdx: index("idx_site_traffic_date").on(table.date),
  }),
);

export const dailyFunnelStats = sqliteTable(
  "daily_funnel_stats",
  {
    id: text("id").primaryKey(),
    date: text("date").notNull(),
    homeUv: integer("home_uv").notNull().default(0),
    ctaClickUv: integer("cta_click_uv").notNull().default(0),
    registerCompleted: integer("register_completed").notNull().default(0),
    dashboardUv: integer("dashboard_uv").notNull().default(0),
    projectCreatedUsers: integer("project_created_users").notNull().default(0),
    deployStartedUsers: integer("deploy_started_users").notNull().default(0),
    webDeploySucceededUsers: integer("web_deploy_succeeded_users").notNull().default(0),
    cliDeploySucceededUsers: integer("cli_deploy_succeeded_users").notNull().default(0),
    totalDeploySucceededUsers: integer("total_deploy_succeeded_users").notNull().default(0),
    deployFailedCount: integer("deploy_failed_count").notNull().default(0),
    urlCopiedUsers: integer("url_copied_users").notNull().default(0),
    urlOpenedUsers: integer("url_opened_users").notNull().default(0),
    d7ReturnedUsers: integer("d7_returned_users").notNull().default(0),
    d7SecondDeployUsers: integer("d7_second_deploy_users").notNull().default(0),
    ...timestamps,
  },
  (table) => ({
    dateUnique: uniqueIndex("uniq_daily_funnel_stats_date").on(table.date),
  }),
);

export const customDomains = sqliteTable(
  "custom_domains",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id").notNull(),
    userId: text("user_id").notNull(),
    domain: text("domain").notNull(),
    status: text("status").notNull().default("pending"),
    cfHostnameId: text("cf_hostname_id"),
    ...timestamps,
  },
  (table) => ({
    domainUnique: uniqueIndex("uniq_custom_domains_domain").on(table.domain),
    projectIdx: index("idx_custom_domains_project_id").on(table.projectId),
    userIdx: index("idx_custom_domains_user_id").on(table.userId),
  }),
);

export const announcements = sqliteTable(
  "announcements",
  {
    id: text("id").primaryKey(),
    title: text("title").notNull(),
    content: text("content").notNull(),
    level: text("level").notNull().default("info"),
    status: text("status").notNull().default("draft"),
    publishedAt: integer("published_at", { mode: "timestamp_ms" }),
    createdByAdminUserId: text("created_by_admin_user_id"),
    ...timestamps,
  },
  (table) => ({
    statusUpdatedIdx: index("idx_announcements_status_updated").on(table.status, table.updatedAt),
  }),
);

export const announcementReads = sqliteTable(
  "announcement_reads",
  {
    id: text("id").primaryKey(),
    announcementId: text("announcement_id").notNull(),
    userId: text("user_id").notNull(),
    readAt: integer("read_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => ({
    announcementUserUnique: uniqueIndex("uniq_announcement_reads_announcement_user").on(
      table.announcementId,
      table.userId,
    ),
    userReadIdx: index("idx_announcement_reads_user_read").on(table.userId, table.readAt),
  }),
);

export const messageTemplates = sqliteTable(
  "message_templates",
  {
    id: text("id").primaryKey(),
    code: text("code").notNull(),
    name: text("name").notNull(),
    type: text("type").notNull().default("plan_change"),
    scenario: text("scenario").notNull().default("manual"),
    level: text("level").notNull().default("info"),
    titleTemplate: text("title_template").notNull(),
    contentTemplate: text("content_template").notNull(),
    variablesJson: jsonText("variables_json").notNull().default("[]"),
    status: text("status").notNull().default("active"),
    createdByAdminUserId: text("created_by_admin_user_id"),
    ...timestamps,
  },
  (table) => ({
    codeUnique: uniqueIndex("uniq_message_templates_code").on(table.code),
    statusTypeIdx: index("idx_message_templates_status_type").on(table.status, table.type),
    activeTypeUnique: uniqueIndex("uniq_active_message_templates_type")
      .on(table.type)
      .where(eq(table.status, "active")),
  }),
);

export const messages = sqliteTable(
  "messages",
  {
    id: text("id").primaryKey(),
    title: text("title").notNull(),
    content: text("content").notNull(),
    type: text("type").notNull().default("admin"),
    level: text("level").notNull().default("info"),
    source: text("source").notNull().default("manual"),
    templateId: text("template_id"),
    targetType: text("target_type").notNull().default("user"),
    senderAdminUserId: text("sender_admin_user_id"),
    metadataJson: jsonText("metadata_json").notNull().default("{}"),
    status: text("status").notNull().default("sent"),
    sentAt: integer("sent_at", { mode: "timestamp_ms" }),
    ...timestamps,
  },
  (table) => ({
    statusSentIdx: index("idx_messages_status_sent").on(table.status, table.sentAt),
    templateIdx: index("idx_messages_template").on(table.templateId),
  }),
);

export const messageRecipients = sqliteTable(
  "message_recipients",
  {
    id: text("id").primaryKey(),
    messageId: text("message_id").notNull(),
    userId: text("user_id").notNull(),
    readAt: integer("read_at", { mode: "timestamp_ms" }),
    deletedAt: integer("deleted_at", { mode: "timestamp_ms" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => ({
    messageUserUnique: uniqueIndex("uniq_message_recipients_message_user").on(
      table.messageId,
      table.userId,
    ),
    userCreatedIdx: index("idx_message_recipients_user_created").on(table.userId, table.createdAt),
    userReadIdx: index("idx_message_recipients_user_read").on(table.userId, table.readAt),
  }),
);

// AI Model configuration
export const aiModels = sqliteTable(
  "ai_models",
  {
    id: text("id").primaryKey(),
    provider: text("provider", { enum: ["openai", "anthropic"] }).notNull(),
    name: text("name").notNull(),
    baseUrl: text("base_url").notNull(),
    apiKey: text("api_key").notNull(),
    model: text("model").notNull(),
    enabled: integer("enabled", { mode: "boolean" }).notNull().default(false),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => ({
    enabledIdx: index("idx_ai_models_enabled").on(table.enabled),
  }),
);

export async function reclaimFreePlanDomainEntitlements(
  db: {
    select: (...args: any[]) => any;
    update: (table: any) => any;
    delete: (table: any) => any;
  },
  routes: { delete: (key: string) => Promise<void> },
  userId: string,
) {
  const rows = await db
    .select({
      projectId: projects.id,
      customSubdomain: projects.customSubdomain,
    })
    .from(projects)
    .where(eq(projects.userId, userId));

  for (const row of rows) {
    if (row.customSubdomain) {
      await routes.delete(row.customSubdomain);
      await db
        .update(projects)
        .set({ customSubdomain: null, updatedAt: new Date() })
        .where(eq(projects.id, row.projectId));
      await db
        .delete(subdomainBindings)
        .where(
          and(
            eq(subdomainBindings.projectId, row.projectId),
            eq(subdomainBindings.subdomain, row.customSubdomain),
            eq(subdomainBindings.type, "custom"),
          ),
        );
    }

    const domains = await db
      .select({ domain: customDomains.domain })
      .from(customDomains)
      .where(
        and(
          eq(customDomains.projectId, row.projectId),
          not(eq(customDomains.status, "expired_downgrade")),
        ),
      );

    for (const domain of domains) {
      await routes.delete(domain.domain);
      await db
        .update(customDomains)
        .set({ status: "expired_downgrade", updatedAt: new Date() })
        .where(eq(customDomains.domain, domain.domain));
    }
  }
}
