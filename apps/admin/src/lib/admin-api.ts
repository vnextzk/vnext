import { api } from "./api";

interface PaginatedResponse<T> {
  items: T[];
  page: number;
  page_size: number;
  total: number;
}

// Users
export interface AdminUser {
  id: string;
  username: string;
  email: string;
  registrationMethod: "email" | "github" | "google";
  plan: string;
  planExpiresAt: string | null;
  status: string;
  createdAt: string;
  lastActiveAt: string | null;
  updatedAt: string;
}

export type AdminUserSortBy = "created_at" | "last_active_at";
export type AdminUserSortOrder = "asc" | "desc";

export async function fetchUsers(params: {
  page?: number;
  page_size?: number;
  q?: string;
  status?: string;
  plan?: string;
  sort_by?: AdminUserSortBy;
  sort_order?: AdminUserSortOrder;
}) {
  const res = await api.get<PaginatedResponse<AdminUser>>("/users", { params });
  return res.data;
}

export async function fetchUserDetail(userId: string) {
  const res = await api.get(`/users/${userId}`);
  return res.data;
}

export async function updateUserPlan(
  userId: string,
  plan: string,
  planExpiresAt?: string | null,
  notify?: {
    notify_user?: boolean;
    message_variables?: Record<string, unknown>;
  },
) {
  const res = await api.patch(`/users/${userId}/plan`, { plan, planExpiresAt, ...(notify ?? {}) });
  return res.data;
}

export async function updateUserStatus(userId: string, status: string) {
  const res = await api.patch(`/users/${userId}/status`, { status });
  return res.data;
}

// Plans
export interface AdminPlan {
  id: string;
  code: string;
  name: string;
  // The description field is deprecated and kept only for compatibility.
  priceCents: number;
  yearlyPriceCents: number;
  originalPriceCents: number;
  originalYearlyPriceCents: number;
  // Promo price fields are deprecated and kept only for compatibility.
  // promoPriceCents: number;
  // promoYearlyPriceCents: number;
  promoActive: boolean;
  promoEndsAt: string | null;
  // The currency field is deprecated and kept only for compatibility.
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
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export async function fetchPlans() {
  const res = await api.get<{ items: AdminPlan[] }>("/plans");
  return res.data.items;
}

export async function updatePlan(
  planId: string,
  data: Partial<{
    // name, description, and currency are deprecated or fixed and cannot be updated.
    price_cents: number;
    yearly_price_cents: number;
    original_price_cents: number;
    original_yearly_price_cents: number;
    promo_price_cents: number | null;
    promo_yearly_price_cents: number | null;
    promo_active: boolean;
    promo_ends_at: string | null;
    // Currency is deprecated.
    billing_period: string;
    project_limit: number;
    deploys_per_day: number;
    upload_max_bytes: number;
    deployment_keep_count: number;
    logs_retention_days: number;
    allow_rollback: boolean;
    allow_custom_subdomain: boolean;
    allow_custom_domain: boolean;
    allow_password_access: boolean;
    show_attribution_badge: boolean;
    sort_order: number;
  }>,
) {
  const res = await api.patch(`/plans/${planId}`, data);
  return res.data;
}

export interface AdminPaymentChannel {
  id: string;
  provider: "creem" | "zpay";
  name: string;
  enabled: boolean;
  isDefault: boolean;
  payCurrency: "USD" | "CNY";
  supportedMethods: Array<"checkout" | "alipay">;
  sortOrder: number;
  config: {
    environment?: "test" | "production";
    api_key_configured?: boolean;
    product_id?: string;
    product_id_monthly?: string;
    product_id_yearly?: string;
    webhook_secret_configured?: boolean;
    success_path?: string;
    cancel_path?: string;
    api_url?: string;
    pid?: string;
    key_configured?: boolean;
    usd_cny_rate?: number;
  };
  createdAt: string;
  updatedAt: string;
}

export async function fetchPaymentChannels() {
  const res = await api.get<{ items: AdminPaymentChannel[] }>("/payment-channels");
  return res.data.items;
}

export async function updatePaymentChannel(
  provider: "creem" | "zpay",
  data: Partial<{
    name: string;
    enabled: boolean;
    is_default: boolean;
    sort_order: number;
    config: Record<string, unknown>;
  }>,
) {
  const res = await api.patch<{ item: AdminPaymentChannel }>(`/payment-channels/${provider}`, data);
  return res.data.item;
}

// Projects
export interface AdminProject {
  id: string;
  name: string;
  randomSubdomain: string;
  customSubdomain: string | null;
  customDomains: { domain: string; status: string }[];
  status: string;
  routeStatus: string;
  currentDeploymentId: string | null;
  isOnline: boolean;
  userId: string;
  username: string | null;
  createdAt: string;
  lastDeploymentAt: string | null;
}

export type AdminProjectSortBy = "created_at" | "last_deployment_at";
export type AdminProjectSortOrder = "asc" | "desc";

export async function fetchProjects(params: {
  page?: number;
  page_size?: number;
  q?: string;
  status?: string;
  username?: string;
  sort_by?: AdminProjectSortBy;
  sort_order?: AdminProjectSortOrder;
}) {
  const res = await api.get<PaginatedResponse<AdminProject>>("/projects", { params });
  return res.data;
}
export async function fetchProjectDetail(projectId: string) {
  const res = await api.get(`/projects/${projectId}`);
  return res.data;
}

export async function deleteProject(
  projectId: string,
  options?: {
    notify_user?: boolean;
    message_variables?: Record<string, unknown>;
  },
) {
  const res = await api.delete(`/projects/${projectId}`, { data: options ?? {} });
  return res.data;
}
// Deployments
export interface AdminDeployment {
  id: string;
  projectId: string;
  userId: string;
  status: string;
  source: string;
  sourceBytes: number | null;
  fileCount: number | null;
  unpackedSize: number | null;
  errorCode: string | null;
  errorMessage: string | null;
  createdAt: string;
  finishedAt: string | null;
  totalMs: number | null;
  queuedMs: number | null;
  validateMs: number | null;
  uploadMs: number | null;
  routeCheckMs: number | null;
  projectName: string;
  username: string;
}

export async function fetchDeployments(params: {
  page?: number;
  page_size?: number;
  status?: string;
  project_id?: string;
}) {
  const res = await api.get<PaginatedResponse<AdminDeployment>>("/deployments", { params });
  return res.data;
}

// Redeem Codes
export interface AdminRedeemCode {
  id: string;
  code: string;
  plan: string;
  durationDays: number;
  maxUses: number;
  usedCount: number;
  status: string;
  expiresAt: string | null;
  createdAt: string;
}

export async function fetchRedeemCodes(params: {
  page?: number;
  page_size?: number;
  status?: string;
  usage_status?: string;
}) {
  const res = await api.get<PaginatedResponse<AdminRedeemCode>>("/redeem-codes", { params });
  return res.data;
}

export async function createRedeemCode(data: {
  plan: string;
  duration_days: number;
  max_uses?: number;
  quantity?: number;
}) {
  const res = await api.post<
    AdminRedeemCode & {
      items?: Array<{ redeem_code_id: string; code: string; status: string }>;
    }
  >("/redeem-codes", data);
  return res.data;
}

export async function updateRedeemCodeStatus(redeemCodeId: string, status: string) {
  const res = await api.patch(`/redeem-codes/${redeemCodeId}/status`, { status });
  return res.data;
}

export async function updateRedeemCode(
  redeemCodeId: string,
  data: {
    duration_days?: number;
    max_uses?: number;
  },
) {
  const res = await api.patch(`/redeem-codes/${redeemCodeId}`, data);
  return res.data;
}

export async function deleteRedeemCode(redeemCodeId: string) {
  const res = await api.delete(`/redeem-codes/${redeemCodeId}`);
  return res.data;
}

export async function bulkUpdateRedeemCodes(
  data:
    | { action: "status"; ids: string[]; status: "active" | "disabled" }
    | { action: "delete"; ids: string[] },
) {
  const res = await api.post("/redeem-codes/bulk", data);
  return res.data;
}

export type LocalizedText = Record<string, string>;

// Announcements
export interface AdminAnnouncement {
  id: string;
  title: LocalizedText;
  content: LocalizedText;
  level: "info" | "warning" | "critical";
  status: "draft" | "published" | "archived";
  publishedAt: string | null;
  createdByAdminUserId: string | null;
  createdAt: string;
  updatedAt: string;
}

export async function fetchAnnouncements(params: {
  page?: number;
  page_size?: number;
  status?: string;
}) {
  const res = await api.get<PaginatedResponse<AdminAnnouncement>>("/announcements", { params });
  return res.data;
}

export async function createAnnouncement(data: {
  title: LocalizedText;
  content: LocalizedText;
  level: "info" | "warning" | "critical";
  status: "draft" | "published" | "archived";
}) {
  const res = await api.post("/announcements", data);
  return res.data;
}

export async function updateAnnouncement(
  announcementId: string,
  data: Partial<{
    title: LocalizedText;
    content: LocalizedText;
    level: "info" | "warning" | "critical";
    status: "draft" | "published" | "archived";
  }>,
) {
  const res = await api.patch(`/announcements/${announcementId}`, data);
  return res.data;
}

export async function updateAnnouncementStatus(
  announcementId: string,
  status: "draft" | "published" | "archived",
) {
  const res = await api.patch(`/announcements/${announcementId}/status`, { status });
  return res.data;
}

export async function deleteAnnouncement(announcementId: string) {
  const res = await api.delete(`/announcements/${announcementId}`);
  return res.data;
}

export async function localizeAnnouncement(data: {
  source_title: string;
  source_content: string;
  target_locales: string[];
}) {
  const res = await api.post<{
    items: {
      title: Record<string, string>;
      content: Record<string, string>;
    };
  }>("/announcements/localize", data);
  return res.data;
}

// Messages
export interface AdminMessage {
  id: string;
  title: LocalizedText;
  content: LocalizedText;
  type: "admin" | "system";
  level: "info" | "warning";
  source: string;
  templateId: string | null;
  targetType: "user" | "all";
  status: string;
  sentAt: string | null;
  createdAt: string;
  recipientCount: number;
  readCount: number | null;
}

export interface AdminMessageTemplate {
  id: string;
  code: string;
  name: string;
  type: "plan_change" | "project_delete";
  level: "info" | "warning";
  titleTemplate: string | Record<string, string>;
  contentTemplate: string | Record<string, string>;
  variablesJson: unknown;
  variables: string[];
  status: "active" | "disabled";
  createdByAdminUserId: string | null;
  createdAt: string;
  updatedAt: string;
}

export async function fetchMessages(params: {
  page?: number;
  page_size?: number;
  type?: string;
}) {
  const res = await api.get<PaginatedResponse<AdminMessage>>("/messages", { params });
  return res.data;
}

export async function sendAdminMessage(data: {
  target_type: "user" | "all";
  user_ids: string[];
  title?: string | Record<string, string>;
  content?: string | Record<string, string>;
  type?: "admin" | "system";
  level?: "info" | "warning";
  template_id?: string;
  variables?: Record<string, unknown>;
}) {
  const res = await api.post("/messages", data);
  return res.data;
}

export async function deleteAdminMessage(messageId: string) {
  const res = await api.delete(`/messages/${messageId}`);
  return res.data;
}

export async function deleteMessageTemplate(templateId: string) {
  const res = await api.delete(`/message-templates/${templateId}`);
  return res.data;
}

// AI Models
export interface AiModel {
  id: string;
  provider: "openai" | "anthropic";
  name: string;
  baseUrl: string;
  apiKey: string;
  model: string;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export async function fetchAiModels() {
  const res = await api.get<{ items: AiModel[] }>("/ai-models");
  return res.data;
}

export async function createAiModel(data: {
  provider: "openai" | "anthropic";
  name: string;
  base_url: string;
  api_key: string;
  model: string;
  enabled: boolean;
}) {
  const res = await api.post("/ai-models", data);
  return res.data;
}

export async function updateAiModel(
  modelId: string,
  data: Partial<{
    provider: "openai" | "anthropic";
    name: string;
    base_url: string;
    api_key: string;
    model: string;
    enabled: boolean;
  }>,
) {
  const res = await api.patch(`/ai-models/${modelId}`, data);
  return res.data;
}

export async function deleteAiModel(modelId: string) {
  const res = await api.delete(`/ai-models/${modelId}`);
  return res.data;
}

export async function fetchMessageTemplates(params: {
  page?: number;
  page_size?: number;
  status?: string;
  type?: string;
}) {
  const res = await api.get<PaginatedResponse<AdminMessageTemplate>>("/message-templates", {
    params,
  });
  return res.data;
}

export async function createMessageTemplate(data: {
  code?: string;
  name: string;
  type: "plan_change" | "project_delete";
  level: "info" | "warning";
  title_template: string | Record<string, string>;
  content_template: string | Record<string, string>;
  variables?: string[];
  status: "active" | "disabled";
}) {
  const res = await api.post("/message-templates", data);
  return res.data;
}

export async function updateMessageTemplate(
  templateId: string,
  data: Partial<{
    name: string;
    type: "plan_change" | "project_delete";
    level: "info" | "warning";
    title_template: string | Record<string, string>;
    content_template: string | Record<string, string>;
    variables?: string[];
    status: "active" | "disabled";
  }>,
) {
  const res = await api.patch(`/message-templates/${templateId}`, data);
  return res.data;
}

export async function updateMessageTemplateStatus(
  templateId: string,
  status: "active" | "disabled",
) {
  const res = await api.patch(`/message-templates/${templateId}/status`, { status });
  return res.data;
}

export async function localizeMessageTemplate(data: {
  source_title: string;
  source_content: string;
  target_locales: string[];
  variables: string[];
}) {
  const res = await api.post<{
    items: Record<string, { title_template: string; content_template: string }>;
  }>("/message-templates/localize", data);
  return res.data;
}

export async function previewMessageTemplate(
  templateId: string,
  variables: Record<string, unknown>,
) {
  const res = await api.post<{ title: LocalizedText | string; content: LocalizedText | string }>(
    `/message-templates/${templateId}/render-preview`,
    { variables },
  );
  return res.data;
}

// Orders
export interface AdminOrder {
  id: string;
  outTradeNo: string;
  userId: string;
  username: string | null;
  planId: string;
  plan: string;
  billingPeriod: string;
  durationDays: number;
  amountCents: number;
  currency: string;
  baseAmountCents: number;
  baseCurrency: string;
  payAmountCents: number;
  payCurrency: string;
  exchangeRate: string;
  provider: string;
  paymentType: string;
  status: string;
  providerOrderId: string | null;
  providerTradeNo: string | null;
  paidAt: string | null;
  closedAt: string | null;
  expiresAt: string;
  createdAt: string;
  updatedAt: string;
}

export async function fetchOrders(params: {
  page?: number;
  page_size?: number;
  order_id?: string;
  status?: string;
  user_id?: string;
  username?: string;
  billing_period?: string;
  created_from?: string;
  created_to?: string;
  paid_from?: string;
  paid_to?: string;
}) {
  const res = await api.get<PaginatedResponse<AdminOrder>>("/orders", { params });
  return res.data;
}

// Payment Events
export interface AdminPaymentEvent {
  id: string;
  orderId: string;
  provider: string;
  eventType: string;
  providerTradeNo: string | null;
  outTradeNo: string | null;
  status: string;
  signatureValid: boolean;
  createdAt: string;
}

export async function fetchPaymentEvents(params: {
  page?: number;
  page_size?: number;
  order_id?: string;
  out_trade_no?: string;
  provider_trade_no?: string;
  status?: string;
}) {
  const res = await api.get<PaginatedResponse<AdminPaymentEvent>>("/payment-events", { params });
  return res.data;
}

// Plan Entitlement Events
export interface AdminPlanEntitlementEvent {
  id: string;
  userId: string;
  username: string | null;
  eventType: string;
  sourceType: string;
  sourceId: string;
  fromPlan: string;
  toPlan: string;
  fromPlanExpiresAt: string | null;
  toPlanExpiresAt: string | null;
  createdAt: string;
}

export async function fetchPlanEntitlementEvents(params: {
  page?: number;
  page_size?: number;
  user_id?: string;
}) {
  const res = await api.get<PaginatedResponse<AdminPlanEntitlementEvent>>(
    "/plan-entitlement-events",
    { params },
  );
  return res.data;
}

// Redeem Code Uses
export interface AdminRedeemCodeUse {
  id: string;
  redeemCodeId: string;
  code: string | null;
  userId: string;
  username: string | null;
  createdAt: string;
}

export async function fetchRedeemCodeUses(params: {
  page?: number;
  page_size?: number;
  code_id?: string;
}) {
  const res = await api.get<PaginatedResponse<AdminRedeemCodeUse>>("/redeem-code-uses", { params });
  return res.data;
}

// Audit Logs
export interface AdminAuditLog {
  id: string;
  adminUserId: string;
  action: string;
  targetType: string | null;
  targetId: string | null;
  payloadJson: unknown | null;
  ip?: string | null;
  createdAt: string;
}

export async function fetchAuditLogs(params: {
  page?: number;
  page_size?: number;
  action?: string;
  target_type?: string;
}) {
  const res = await api.get<PaginatedResponse<AdminAuditLog>>("/audit-logs", { params });
  return res.data;
}

// Settings / Maintenance
export interface MaintenanceSettings {
  enabled: boolean;
  retry_after_seconds: number;
}

export async function getMaintenanceSettings() {
  const res = await api.get<MaintenanceSettings>("/settings/maintenance");
  return res.data;
}

export async function updateMaintenanceSettings(data: {
  enabled: boolean;
  retry_after_seconds?: number;
}) {
  const res = await api.put<MaintenanceSettings>("/settings/maintenance", data);
  return res.data;
}

// Settings / Rate Limits
export interface RateLimitSettings {
  register_per_minute: number;
  login_per_minute: number;
  email_code_per_minute: number;
  email_code_per_day: number;
  email_code_validity_minutes: number;
  deploy_per_minute: number;
  order_payment_timeout_minutes: number;
}

export async function getRateLimitSettings() {
  const res = await api.get<RateLimitSettings>("/settings/rate-limits");
  return res.data;
}

export async function updateRateLimitSettings(data: RateLimitSettings) {
  const res = await api.put<RateLimitSettings>("/settings/rate-limits", data);
  return res.data;
}

// Settings / Deploy Limits
export interface DeployLimitSettings {
  unpacked_max_bytes: number;
  max_file_count: number;
  max_single_file_bytes: number;
}

export async function getDeployLimitSettings() {
  const res = await api.get<DeployLimitSettings>("/settings/deploy-limits");
  return res.data;
}

export async function updateDeployLimitSettings(data: DeployLimitSettings) {
  const res = await api.put<DeployLimitSettings>("/settings/deploy-limits", data);
  return res.data;
}

// Settings / Registration
export interface RegistrationSettings {
  enabled: boolean;
}

export async function getRegistrationSettings() {
  const res = await api.get<RegistrationSettings>("/settings/registration");
  return res.data;
}

export async function updateRegistrationSettings(data: RegistrationSettings) {
  const res = await api.put<RegistrationSettings>("/settings/registration", data);
  return res.data;
}

// Settings / Community Entry
export interface CommunityEntrySettings {
  discord_invite_url: string | null;
  qq_group_url: string | null;
}

export async function getCommunityEntrySettings() {
  const res = await api.get<CommunityEntrySettings>("/settings/community-entry");
  return res.data;
}

export async function updateCommunityEntrySettings(data: {
  discord_invite_url: string | null;
  qq_group_url: string | null;
}) {
  const res = await api.put<CommunityEntrySettings>("/settings/community-entry", data);
  return res.data;
}

// Dashboard stats
export interface DashboardStats {
  totalUsers: number;
  totalProjects: number;
  totalDeployments: number;
  todayPv: number;
  maintenanceEnabled: boolean;
}

export async function fetchDashboardStats() {
  const res = await api.get<DashboardStats>("/dashboard/stats");
  return res.data;
}

// Console stats
export interface ConsoleStats {
  // Core metrics
  totalUsers: number;
  todayNewUsers: number;
  totalProUsers: number;
  todayConvertedUsers: number;
  todaySitePv: number;
  todaySiteUv: number;
  todayHostPv: number;
  todayHostUv: number;

  // Plan distribution
  planDistribution: {
    free: number;
    pro: number;
  };

  // Trend data
  userGrowthTrend: Array<{
    date: string;
    count: number;
  }>;
  proUserGrowthTrend: Array<{
    date: string;
    count: number;
  }>;
  siteTrafficTrend: Array<{
    date: string;
    pv: number;
    uv: number;
  }>;
  hostTrafficTrend: Array<{
    date: string;
    pv: number;
    uv: number;
  }>;

  // Conversion funnel
  conversionFunnel: {
    registered: number;
    hasDeployment: number;
    paidUsers: number;
  };

  // Recent deployments
  recentDeployments: Array<{
    id: string;
    projectId: string;
    status: string;
    createdAt: string;
    projectName: string | null;
  }>;
}

export async function fetchConsoleStats() {
  const res = await api.get<ConsoleStats>("/console/stats");
  return res.data;
}
