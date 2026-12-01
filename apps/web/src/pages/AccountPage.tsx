import {
  ArrowUpRight,
  CheckCircle2,
  Copy,
  KeyRound,
  Loader2,
  Lock,
  RefreshCw,
  ShieldCheck,
  Terminal,
} from "lucide-react";
import { type FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { Breadcrumbs } from "../components/breadcrumbs.js";
import { Nav } from "../components/nav.js";
import { SiteFooter } from "../components/site-footer.js";
import { apiGet, apiPost } from "../lib/api.js";
import { useAuth } from "../lib/auth.js";
import { formatBytes, formatDate, relativeTime } from "../lib/format.js";

type AccountInfo = {
  id: string;
  username: string;
  email: string;
  plan: string;
  email_verified: boolean;
  plan_expires_at: string | null;
  status: string;
  created_at: string | null;
  updated_at: string | null;
  deploys_today: number;
  oauth_accounts: Array<{ provider: string; email: string | null }>;
};

type CliTokenInfo = {
  token: string | null;
  token_last_used_at: string | null;
  token_reset_at: string | null;
};

type ProjectItem = {
  id: string;
  today_html_pv: number;
};

type PlanInfo = {
  code: string;
  name: string;
  project_limit: number;
  deploys_per_day: number;
  upload_max_bytes: number;
  deployment_keep_count: number;
  logs_retention_days: number;
  allow_rollback: boolean;
  allow_custom_subdomain: boolean;
  allow_custom_domain: boolean;
  show_attribution_badge: boolean;
};

function StatusPill({ active, children }: { active: boolean; children: React.ReactNode }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10.5px] font-medium ${
        active
          ? "border-emerald-live/25 bg-emerald-live/8 text-emerald-live"
          : "border-muted/30 bg-muted/10 text-muted-foreground"
      }`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${active ? "bg-emerald-live" : "bg-muted-foreground"}`}
      />
      {children}
    </span>
  );
}

function PlanBadge({ plan }: { plan: string }) {
  const isPro = plan.toLowerCase() === "pro";
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.14em] ${
        isPro
          ? "border-plasma/30 bg-foreground text-background shadow-[0_0_18px_-12px_var(--plasma)]"
          : "border-border bg-muted/30 text-muted-foreground"
      }`}
    >
      {isPro && (
        <span className="h-1.5 w-1.5 rounded-full bg-plasma shadow-[0_0_8px_var(--plasma)]" />
      )}
      {isPro ? "Pro Plan" : "Free Plan"}
    </span>
  );
}

function Metric({
  label,
  value,
  detail,
}: {
  label: string;
  value: string;
  detail?: string;
}) {
  return (
    <div className="min-w-0">
      <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
        {label}
      </div>
      <div className="mt-1 truncate font-mono text-sm tracking-tight text-foreground">{value}</div>
      {detail && <div className="mt-1 truncate text-[12px] text-muted-foreground">{detail}</div>}
    </div>
  );
}

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="tactile rounded-xl p-5">
      <div className="mb-5">
        <h2 className="text-sm font-semibold tracking-tight text-foreground">{title}</h2>
        {description && <p className="mt-1 text-[12px] text-muted-foreground">{description}</p>}
      </div>
      {children}
    </section>
  );
}

function ConfirmPanel({
  open,
  title,
  description,
  confirmText,
  loading,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmText: string;
  loading: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center px-4">
      <button
        type="button"
        aria-label={t("common.cancel")}
        className="absolute inset-0 bg-background/70 backdrop-blur-sm"
        onClick={onCancel}
        disabled={loading}
      />
      <div className="relative w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-[0_24px_80px_-24px_rgba(0,0,0,0.45)]">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border bg-background text-muted-foreground">
            <RefreshCw className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold tracking-tight text-foreground">{title}</h3>
            <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{description}</p>
          </div>
        </div>
        <div className="mt-6 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={loading}
            className="inline-flex h-9 items-center rounded-md border border-border px-3 text-sm text-muted-foreground transition hover:text-foreground disabled:opacity-40"
          >
            {t("common.cancel")}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={loading}
            className="inline-flex h-9 items-center gap-1.5 rounded-md bg-foreground px-3 text-sm font-medium text-background transition hover:bg-foreground/90 disabled:opacity-50"
          >
            {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {loading ? t("account.cliTokenResetting") : confirmText}
          </button>
        </div>
      </div>
    </div>
  );
}

export function AccountPage() {
  const { t } = useTranslation();
  const { user, setUser } = useAuth();
  const [account, setAccount] = useState<AccountInfo | null>(null);
  const [cliToken, setCliToken] = useState<CliTokenInfo | null>(null);
  const [projects, setProjects] = useState<ProjectItem[]>([]);
  const [plans, setPlans] = useState<PlanInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [resettingToken, setResettingToken] = useState(false);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [passwordForm, setPasswordForm] = useState({
    current: "",
    next: "",
    confirm: "",
  });
  const [changingPassword, setChangingPassword] = useState(false);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const [accountData, tokenData, projectData, planData] = await Promise.all([
        apiGet<AccountInfo>("/api/account/me"),
        apiGet<CliTokenInfo>("/api/account/cli-token"),
        apiGet<{ items: ProjectItem[] }>("/api/projects"),
        apiGet<{ items: PlanInfo[] }>("/api/plans"),
      ]);
      setAccount(accountData);
      setCliToken(tokenData);
      setProjects(projectData.items);
      setPlans(planData.items);
    } catch {
      toast.error(t("account.toast.loadFailed"));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const activePlan = useMemo(() => {
    const code = account?.plan ?? user?.plan ?? "free";
    return plans.find((plan) => plan.code === code) ?? plans[0] ?? null;
  }, [account?.plan, plans, user?.plan]);

  const todayVisits = projects.reduce((sum, project) => sum + project.today_html_pv, 0);
  const expiresAt = account?.plan_expires_at ? new Date(account.plan_expires_at) : null;
  const expiresLabel =
    activePlan?.code === "pro"
      ? expiresAt
        ? t("account.expiresAt", { date: formatDate(account?.plan_expires_at) })
        : t("account.longTermValid")
      : t("account.canUpgrade");
  const planActionLabel =
    activePlan?.code === "pro" ? t("account.renewPro") : t("account.upgradePro");

  const copyText = async (text: string, label: string) => {
    await navigator.clipboard?.writeText(text).catch(() => {});
    toast.success(t("account.toast.copied", { label }));
  };

  const resetToken = async () => {
    setResettingToken(true);
    try {
      await apiPost<{ revoked: boolean }>("/api/account/cli-token/reset", {});
      setCliToken((prev) => ({
        token: null,
        token_last_used_at: prev?.token_last_used_at ?? null,
        token_reset_at: new Date().toISOString(),
      }));
      setResetConfirmOpen(false);
      toast.success(t("account.toast.cliResetDone"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("account.toast.resetFailed"));
    } finally {
      setResettingToken(false);
    }
  };

  const changePassword = async (event: FormEvent) => {
    event.preventDefault();
    if (passwordForm.next.length < 8) {
      toast.error(t("account.toast.passwordMin8"));
      return;
    }
    if (passwordForm.next !== passwordForm.confirm) {
      toast.error(t("account.toast.passwordMismatch"));
      return;
    }
    setChangingPassword(true);
    try {
      await apiPost("/api/account/password", {
        current_password: passwordForm.current,
        new_password: passwordForm.next,
      });
      setPasswordForm({ current: "", next: "", confirm: "" });
      setPasswordOpen(false);
      toast.success(t("account.toast.passwordUpdated"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("account.toast.passwordChangeFailed"));
    } finally {
      setChangingPassword(false);
    }
  };

  if (loading || !account) {
    return (
      <div className="min-h-screen bg-background text-foreground relative">
        <div className="fixed inset-0 bg-microdots pointer-events-none" />
        <Nav />
        <main className="mx-auto max-w-6xl px-6 py-10">
          <div className="h-28 rounded-xl bg-muted/40 animate-pulse" />
          <div className="mt-6 grid gap-5 lg:grid-cols-[1fr_320px]">
            <div className="space-y-4">
              <div className="h-52 rounded-xl bg-muted/40 animate-pulse" />
              <div className="h-44 rounded-xl bg-muted/40 animate-pulse" />
            </div>
            <div className="h-64 rounded-xl bg-muted/40 animate-pulse" />
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background text-foreground relative">
      <div className="fixed inset-0 bg-microdots pointer-events-none" />
      <div className="fixed inset-0 cockpit-vignette pointer-events-none" />
      <div className="relative flex min-h-screen flex-col">
        <Nav />
        <main className="mx-auto w-full max-w-6xl flex-1 px-6 pb-16 pt-9">
          <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
            <div>
              <Breadcrumbs
                items={[
                  { label: t("nav.dashboard"), to: "/dashboard" },
                  { label: t("account.breadcrumb.account") },
                ]}
              />
              <h1 className="mt-3 text-[28px] font-semibold tracking-tight text-foreground">
                {t("account.title")}
              </h1>
              <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[12px] text-muted-foreground">
                <span>{account.email}</span>
                <span className="text-border">·</span>
                <PlanBadge plan={account.plan} />
              </div>
            </div>
            <Link
              to="/dashboard"
              className="group inline-flex items-center gap-1 font-mono text-[12px] text-muted-foreground transition hover:text-foreground"
            >
              {t("account.backToConsole")}
              <ArrowUpRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
            </Link>
          </div>

          <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
            <div className="space-y-5">
              <Section title={t("account.planUsage")} description={expiresLabel}>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  <Metric
                    label={t("account.project")}
                    value={`${projects.length} / ${activePlan?.project_limit ?? "—"}`}
                    detail={t("account.projectDetail")}
                  />
                  <Metric
                    label={t("account.deploysToday")}
                    value={`${account.deploys_today} / ${activePlan?.deploys_per_day ?? "—"}`}
                    detail={t("account.deploysTodayDetail")}
                  />
                  <Metric
                    label={t("account.todayVisits")}
                    value={todayVisits.toLocaleString()}
                    detail={t("account.todayVisitsDetail")}
                  />
                  <Metric
                    label={t("account.uploadLimit")}
                    value={activePlan ? formatBytes(activePlan.upload_max_bytes) : "—"}
                    detail={t("account.uploadLimitDetail")}
                  />
                  <Metric
                    label={t("account.versionKeep")}
                    value={`${activePlan?.deployment_keep_count ?? "—"}`}
                    detail={t("account.versionKeepDetail")}
                  />
                  <Metric
                    label={t("account.plan")}
                    value={
                      account.plan === "pro" ? t("dashboard.planPro") : t("dashboard.planFree")
                    }
                    detail={expiresLabel}
                  />
                </div>
              </Section>

              <Section title={t("account.devAccess")} description={t("account.devAccessDesc")}>
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border/60 px-3 py-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-sm font-medium">
                        <KeyRound className="h-4 w-4 text-muted-foreground" />
                        {t("account.cliAuthorization")}
                      </div>
                      <div className="mt-1 text-xs text-muted-foreground">
                        {cliToken?.token
                          ? t("account.cliAuthorizationActive")
                          : t("account.cliAuthorizationInactive")}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => setResetConfirmOpen(true)}
                        disabled={resettingToken}
                        className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border px-2.5 text-xs transition hover:border-border-strong disabled:opacity-40"
                      >
                        {resettingToken ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <RefreshCw className="h-3.5 w-3.5" />
                        )}
                        {resettingToken
                          ? t("account.cliTokenResetting")
                          : t("account.cliTokenReset")}
                      </button>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border/60 px-3 py-3">
                    <div>
                      <div className="flex items-center gap-2 text-sm font-medium">
                        <Terminal className="h-4 w-4 text-muted-foreground" />
                        API Endpoint
                      </div>
                      <div className="mt-1 font-mono text-xs text-muted-foreground">
                        https://api.vnext.cc
                      </div>
                    </div>
                    <button
                      onClick={() => copyText("https://api.vnext.cc", "API Endpoint")}
                      className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border px-2.5 text-xs transition hover:border-border-strong"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      {t("common.copy")}
                    </button>
                  </div>
                </div>
              </Section>

              <Section
                title={t("account.securitySettings")}
                description={t("account.securityDesc")}
              >
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border/60 px-3 py-3">
                    <div>
                      <div className="flex items-center gap-2 text-sm font-medium">
                        <Lock className="h-4 w-4 text-muted-foreground" />
                        {t("account.loginPassword")}
                      </div>
                      <div className="mt-1 text-xs text-muted-foreground">
                        {t("account.passwordDesc")}
                      </div>
                    </div>
                    <button
                      onClick={() => setPasswordOpen((value) => !value)}
                      className="h-8 rounded-md border border-border px-2.5 text-xs transition hover:border-border-strong"
                    >
                      {passwordOpen ? t("account.collapse") : t("account.change")}
                    </button>
                  </div>
                  {passwordOpen && (
                    <form
                      onSubmit={changePassword}
                      className="grid gap-2 rounded-lg border border-border/60 bg-surface/40 p-3"
                    >
                      <input
                        type="password"
                        value={passwordForm.current}
                        onChange={(event) =>
                          setPasswordForm((prev) => ({ ...prev, current: event.target.value }))
                        }
                        placeholder={t("account.currentPassword")}
                        className="h-9 rounded-md border border-border bg-background px-3 text-sm outline-none focus:border-border-strong"
                      />
                      <input
                        type="password"
                        value={passwordForm.next}
                        onChange={(event) =>
                          setPasswordForm((prev) => ({ ...prev, next: event.target.value }))
                        }
                        placeholder={t("account.newPasswordHint")}
                        className="h-9 rounded-md border border-border bg-background px-3 text-sm outline-none focus:border-border-strong"
                      />
                      <input
                        type="password"
                        value={passwordForm.confirm}
                        onChange={(event) =>
                          setPasswordForm((prev) => ({ ...prev, confirm: event.target.value }))
                        }
                        placeholder={t("account.confirmNewPassword")}
                        className="h-9 rounded-md border border-border bg-background px-3 text-sm outline-none focus:border-border-strong"
                      />
                      <div className="flex justify-end">
                        <button
                          disabled={changingPassword}
                          className="inline-flex h-9 items-center gap-1.5 rounded-md bg-foreground px-3.5 text-[13px] font-medium text-background transition disabled:opacity-40"
                        >
                          {changingPassword && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                          {changingPassword ? t("common.saving") : t("account.savePassword")}
                        </button>
                      </div>
                    </form>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border/60 px-3 py-3">
                    <div>
                      <div className="flex items-center gap-2 text-sm font-medium">
                        <ShieldCheck className="h-4 w-4 text-muted-foreground" />
                        {t("account.thirdPartyLogin")}
                      </div>
                      <div className="mt-1 text-xs text-muted-foreground">
                        {t("account.oauthConnected", { count: account.oauth_accounts.length || 0 })}
                      </div>
                    </div>
                    <span className="text-xs text-muted-foreground">
                      {t("account.bindManagement")}
                    </span>
                  </div>
                </div>
              </Section>
            </div>

            <aside className="space-y-5">
              <Section title={t("account.planBenefits")} description={expiresLabel}>
                <div className="space-y-3 text-sm">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-muted-foreground">{t("account.currentPlan")}</span>
                    <span className="font-mono text-xs">
                      {account.plan === "pro" ? t("dashboard.planPro") : t("dashboard.planFree")}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-muted-foreground">{t("account.projectQuota")}</span>
                    <span className="font-mono text-xs">{activePlan?.project_limit ?? "—"}</span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-muted-foreground">{t("account.dailyDeploys")}</span>
                    <span className="font-mono text-xs">{activePlan?.deploys_per_day ?? "—"}</span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-muted-foreground">{t("account.singleUpload")}</span>
                    <span className="font-mono text-xs">
                      {activePlan ? formatBytes(activePlan.upload_max_bytes) : "—"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-muted-foreground">{t("account.versionRetention")}</span>
                    <span className="font-mono text-xs">
                      {activePlan?.deployment_keep_count ?? "—"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-muted-foreground">{t("account.logRetention")}</span>
                    <span className="font-mono text-xs">
                      {activePlan?.logs_retention_days ?? "—"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-muted-foreground">{t("account.customDomain")}</span>
                    <StatusPill active={Boolean(activePlan?.allow_custom_domain)}>
                      {activePlan?.allow_custom_domain
                        ? t("account.featureAvailable")
                        : t("account.featureDisabled")}
                    </StatusPill>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-muted-foreground">{t("account.customSubdomain")}</span>
                    <StatusPill active={Boolean(activePlan?.allow_custom_subdomain)}>
                      {activePlan?.allow_custom_subdomain
                        ? t("account.featureAvailable")
                        : t("account.featureDisabled")}
                    </StatusPill>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-muted-foreground">{t("account.versionRollback")}</span>
                    <StatusPill active={Boolean(activePlan?.allow_rollback)}>
                      {activePlan?.allow_rollback
                        ? t("account.featureAvailable")
                        : t("account.featureDisabled")}
                    </StatusPill>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-muted-foreground">{t("account.attributionBadge")}</span>
                    <StatusPill active={!activePlan?.show_attribution_badge}>
                      {activePlan?.show_attribution_badge
                        ? t("account.badgeShow")
                        : t("account.badgeHide")}
                    </StatusPill>
                  </div>
                </div>
                <Link
                  to="/account/billing"
                  className="mt-5 inline-flex h-9 w-full items-center justify-center rounded-md bg-foreground px-3.5 text-[13px] font-medium text-background transition hover:bg-foreground/90"
                >
                  {planActionLabel}
                </Link>
              </Section>

              <Section title={t("account.statusSection")}>
                <div className="space-y-3 text-sm">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-muted-foreground">{t("account.statusLabel")}</span>
                    <StatusPill active={account.status === "active"}>
                      {account.status === "active" ? t("account.status.active") : account.status}
                    </StatusPill>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-muted-foreground">{t("account.emailLabel")}</span>
                    <StatusPill active={account.email_verified}>
                      {account.email_verified
                        ? t("account.status.verified")
                        : t("account.status.unverified")}
                    </StatusPill>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-muted-foreground">{t("account.plan")}</span>
                    <span className="font-mono text-xs">
                      {account.plan === "pro" ? t("dashboard.planPro") : t("dashboard.planFree")}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-muted-foreground">{t("account.proExpiry")}</span>
                    <span className="font-mono text-xs">{formatDate(account.plan_expires_at)}</span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-muted-foreground">{t("account.joinDate")}</span>
                    <span className="font-mono text-xs">{formatDate(account.created_at)}</span>
                  </div>
                </div>
              </Section>

              <Section title={t("account.activity")}>
                <div className="space-y-3 text-sm">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-muted-foreground">{t("account.cliRecentUse")}</span>
                    <span className="font-mono text-xs">
                      {relativeTime(cliToken?.token_last_used_at, "account.unused")}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-muted-foreground">{t("account.tokenReset")}</span>
                    <span className="font-mono text-xs">
                      {relativeTime(cliToken?.token_reset_at, "account.unused")}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-muted-foreground">{t("account.accountUpdate")}</span>
                    <span className="font-mono text-xs">
                      {relativeTime(account.updated_at, "account.unused")}
                    </span>
                  </div>
                </div>
              </Section>

              <div className="tactile rounded-xl p-5">
                <div className="flex items-center gap-2 text-sm font-medium">
                  <CheckCircle2 className="h-4 w-4 text-emerald-live" />
                  {t("account.configNormal")}
                </div>
                <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                  {t("account.configNormalDesc")}
                </p>
              </div>
            </aside>
          </div>
        </main>
        <SiteFooter />
      </div>
      <ConfirmPanel
        open={resetConfirmOpen}
        title={t("account.cliResetConfirmTitle")}
        description={t("account.toast.cliResetConfirm")}
        confirmText={t("account.cliTokenReset")}
        loading={resettingToken}
        onCancel={() => setResetConfirmOpen(false)}
        onConfirm={resetToken}
      />
    </div>
  );
}
