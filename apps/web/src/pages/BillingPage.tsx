import { ArrowUpRight, CheckCircle2, Loader2, WalletCards, X } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { type FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Breadcrumbs } from "../components/breadcrumbs.js";
import { Nav } from "../components/nav.js";
import { SiteFooter } from "../components/site-footer.js";
import { ApiError, apiGet, apiPost } from "../lib/api.js";
import { useAuth } from "../lib/auth.js";
import { formatBytes, formatDate } from "../lib/format.js";

type AccountInfo = {
  id: string;
  email: string;
  plan: string;
  plan_expires_at: string | null;
  deploys_today: number;
};

type ProjectItem = {
  id: string;
};

type PlanInfo = {
  code: string;
  name: string;
  price_cents: number;
  yearly_price_cents: number;
  original_price_cents: number;
  original_yearly_price_cents: number;
  // promo_price_cents 和 promo_yearly_price_cents 已废弃
  // promo_price_cents: number;
  // promo_yearly_price_cents: number;
  promo_active: boolean;
  promo_ends_at: string | null;
  currency: string;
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
};

type CheckoutOrder = {
  order_id: string;
  out_trade_no: string;
  status: string;
  amount_cents: number;
  currency: string;
  base_amount_cents: number;
  base_currency: string;
  pay_amount_cents: number;
  pay_currency: string;
  exchange_rate: string;
  provider: "creem" | "zpay";
  billing_period: "monthly" | "yearly";
  payment_type: "checkout" | "alipay";
  payment_method: "checkout" | "alipay";
  pay_url: string | null;
  checkout_url: string | null;
  qr_code: string | null;
  qr_image: string | null;
  expires_at: string;
  paid_at?: string | null;
};

type PaymentOption = {
  provider: "creem" | "zpay";
  name: string;
  payment_method: "checkout" | "alipay";
  base_amount_cents: number;
  base_currency: string;
  pay_amount_cents: number;
  pay_currency: string;
  exchange_rate: string;
  is_default: boolean;
};

type PaymentOptionsResponse = {
  base_amount_cents: number;
  base_currency: string;
  billing_period: "monthly" | "yearly";
  default_provider: "creem" | "zpay" | null;
  items: PaymentOption[];
};

function formatMoney(amountCents: number, currency = "USD"): string {
  const symbol = ["CNY", "RMB"].includes(currency.toUpperCase()) ? "¥" : "$";
  return `${symbol}${(amountCents / 100).toFixed(2)}`;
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

function Section({
  title,
  description,
  action,
  children,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="tactile rounded-xl p-5">
      <div className="mb-5 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold tracking-tight text-foreground">{title}</h2>
          {description && <p className="mt-1 text-[12px] text-muted-foreground">{description}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function BillingPeriodSwitch({
  value,
  onChange,
  t,
}: {
  value: "monthly" | "yearly";
  onChange: (value: "monthly" | "yearly") => void;
  t: (key: string) => string;
}) {
  return (
    <div className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-border/60 bg-muted/40 p-0.5 font-mono text-[11px]">
      <button
        type="button"
        onClick={() => onChange("monthly")}
        className={`rounded-full px-3 py-1.5 transition-all duration-300 ${
          value === "monthly"
            ? "bg-foreground text-background shadow-sm"
            : "text-muted-foreground hover:text-foreground"
        }`}
      >
        {t("billing.monthly")}
      </button>
      <button
        type="button"
        onClick={() => onChange("yearly")}
        className={`rounded-full px-3 py-1.5 transition-all duration-300 ${
          value === "yearly"
            ? "bg-foreground text-background shadow-sm"
            : "text-muted-foreground hover:text-foreground"
        }`}
      >
        {t("billing.yearly")}
      </button>
    </div>
  );
}

function BoolValue({ enabled }: { enabled: boolean }) {
  return enabled ? (
    <span className="inline-flex h-6 w-6 items-center justify-center rounded-full text-foreground">
      <CheckCircle2 className="h-3.5 w-3.5" />
    </span>
  ) : (
    <span className="font-mono text-sm text-muted-foreground/70">—</span>
  );
}

function ProFeature({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2.5">
      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-border bg-surface/70 text-foreground">
        <CheckCircle2 className="h-3 w-3" />
      </span>
      <span className="text-foreground">{children}</span>
    </div>
  );
}

export function BillingPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { user, setUser } = useAuth();
  const [account, setAccount] = useState<AccountInfo | null>(null);
  const [projects, setProjects] = useState<ProjectItem[]>([]);
  const [plans, setPlans] = useState<PlanInfo[]>([]);
  const [redeemCode, setRedeemCode] = useState("");
  const [redeeming, setRedeeming] = useState(false);
  const [loading, setLoading] = useState(true);
  const [checkout, setCheckout] = useState<CheckoutOrder | null>(null);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [creatingOrder, setCreatingOrder] = useState(false);
  const [billingPeriod, setBillingPeriod] = useState<"monthly" | "yearly">("monthly");
  const [paymentOptions, setPaymentOptions] = useState<PaymentOption[]>([]);
  const [selectedProvider, setSelectedProvider] = useState<"creem" | "zpay" | null>(null);
  const [paymentSuccessHandled, setPaymentSuccessHandled] = useState(false);
  const [closeCountdown, setCloseCountdown] = useState<number | null>(null);

  const fetchData = useCallback(
    async (showLoading = true) => {
      if (showLoading) setLoading(true);
      try {
        const [accountData, projectData, planData] = await Promise.all([
          apiGet<AccountInfo>("/api/account/me"),
          apiGet<{ items: ProjectItem[] }>("/api/projects"),
          apiGet<{ items: PlanInfo[] }>("/api/plans"),
        ]);
        setAccount(accountData);
        setProjects(projectData.items);
        setPlans(planData.items);
      } catch (err) {
        console.error("Failed to fetch billing data:", err);
        if (err instanceof ApiError && err.code === "UNAUTHORIZED") {
          window.location.href = "/login";
          return;
        }
        toast.error(t("billing.toast.loadFailed"));
        setAccount({
          id: "",
          email: "",
          plan: "free",
          plan_expires_at: null,
          deploys_today: 0,
        });
      } finally {
        if (showLoading) setLoading(false);
      }
    },
    [t],
  );

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const payment = params.get("payment");
    if (payment === "success") {
      toast.success(t("billing.toast.paymentSubmitted"));
      fetchData(false);
    }
    if (payment === "cancelled") {
      toast.info(t("billing.toast.paymentCancelled"));
    }
    if (payment) {
      params.delete("payment");
      const query = params.toString();
      window.history.replaceState(
        null,
        "",
        `${window.location.pathname}${query ? `?${query}` : ""}`,
      );
    }
  }, [fetchData, t]);

  useEffect(() => {
    let cancelled = false;
    apiGet<PaymentOptionsResponse>(`/api/billing/payment-options?billing_period=${billingPeriod}`)
      .then((result) => {
        if (cancelled) return;
        setPaymentOptions(result.items);
        setSelectedProvider((current) => {
          if (current && result.items.some((item) => item.provider === current)) return current;
          return result.default_provider ?? result.items[0]?.provider ?? null;
        });
      })
      .catch(() => {
        if (!cancelled) setPaymentOptions([]);
      });
    return () => {
      cancelled = true;
    };
  }, [billingPeriod]);

  useEffect(() => {
    if (!checkoutOpen || !checkout || checkout.status !== "pending") return;
    const timer = window.setInterval(async () => {
      try {
        const order = await apiGet<CheckoutOrder>(`/api/billing/orders/${checkout.order_id}`);
        setCheckout(order);
      } catch {
        // Polling failures are transient; the modal stays open for the next tick.
      }
    }, 2500);
    return () => window.clearInterval(timer);
  }, [checkout, checkoutOpen]);

  useEffect(() => {
    if (!checkoutOpen || checkout?.status !== "paid" || paymentSuccessHandled) return;
    setPaymentSuccessHandled(true);
    setCloseCountdown(3);
    toast.success(t("billing.toast.proActivated"));
    fetchData(false).then(async () => {
      const accountData = await apiGet<AccountInfo>("/api/account/me");
      if (user) {
        setUser({ ...user, plan: accountData.plan, plan_expires_at: accountData.plan_expires_at });
      }
    });
  }, [checkout?.status, checkoutOpen, fetchData, paymentSuccessHandled, setUser, user, t]);

  useEffect(() => {
    if (closeCountdown === null) return;
    if (closeCountdown <= 0) {
      setCheckoutOpen(false);
      setCloseCountdown(null);
      return;
    }
    const timer = window.setTimeout(
      () => setCloseCountdown((value) => (value === null ? null : value - 1)),
      1000,
    );
    return () => window.clearTimeout(timer);
  }, [closeCountdown]);

  const freePlan = plans.find((plan) => plan.code === "free") ?? null;
  const proPlan = plans.find((plan) => plan.code === "pro") ?? null;
  const activePlan = useMemo(() => {
    const code = account?.plan ?? user?.plan ?? "free";
    return plans.find((plan) => plan.code === code) ?? plans[0] ?? null;
  }, [account?.plan, plans, user?.plan]);
  const isPro = activePlan?.code === "pro";
  const actionLabel = isPro ? t("billing.renewPro") : t("billing.upgradeToPro");

  const isPromoActive =
    proPlan &&
    // promo_price_cents 已废弃，改为检查 promo_active
    proPlan.promo_active === true &&
    proPlan.promo_ends_at &&
    new Date(proPlan.promo_ends_at) > new Date();

  // 活动开启时使用 price_cents 作为实际价格，original_price_cents 作为划线价
  const proAmountCents = proPlan
    ? billingPeriod === "yearly"
      ? proPlan.yearly_price_cents
      : proPlan.price_cents
    : 0;
  const proOriginalCents =
    proPlan && isPromoActive
      ? billingPeriod === "yearly"
        ? proPlan.original_yearly_price_cents || proPlan.yearly_price_cents
        : proPlan.original_price_cents || proPlan.price_cents
      : 0;

  const proPrice =
    proPlan && typeof proAmountCents === "number" ? formatMoney(proAmountCents, "USD") : "—";
  const proOriginalPrice =
    proPlan && typeof proOriginalCents === "number" && proOriginalCents > proAmountCents!
      ? formatMoney(proOriginalCents, "USD")
      : null;
  const selectedPaymentOption =
    paymentOptions.find((item) => item.provider === selectedProvider) ?? paymentOptions[0] ?? null;

  const redeem = async (event: FormEvent) => {
    event.preventDefault();
    const code = redeemCode.trim();
    if (!code) return;
    setRedeeming(true);
    try {
      const result = await apiPost<{ plan: string; plan_expires_at: string }>(
        "/api/account/redeem-code",
        { code },
      );
      setAccount((prev) =>
        prev ? { ...prev, plan: result.plan, plan_expires_at: result.plan_expires_at } : prev,
      );
      if (user) setUser({ ...user, plan: result.plan, plan_expires_at: result.plan_expires_at });
      setRedeemCode("");
      toast.success(t("billing.toast.redeemSuccess"));
    } catch (err) {
      if (err instanceof ApiError && err.code === "VALIDATION_FAILED") {
        toast.error(t("billing.toast.redeemFormatError"));
      } else {
        toast.error(err instanceof Error ? err.message : t("billing.toast.redeemFailed"));
      }
    } finally {
      setRedeeming(false);
    }
  };

  const startCheckout = async () => {
    setCreatingOrder(true);
    setPaymentSuccessHandled(false);
    setCloseCountdown(null);
    try {
      const order = await apiPost<CheckoutOrder>("/api/billing/checkout", {
        plan: "pro",
        billing_period: billingPeriod,
        provider: selectedProvider ?? undefined,
      });
      setCheckout(order);
      if (order.provider === "creem" && order.checkout_url) {
        window.location.href = order.checkout_url;
      } else {
        setCheckoutOpen(true);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("billing.toast.checkoutFailed"));
    } finally {
      setCreatingOrder(false);
    }
  };

  const compareRows = [
    {
      label: t("billing.projectQuota"),
      free: freePlan ? `${freePlan.project_limit}` : "—",
      pro: proPlan ? `${proPlan.project_limit}` : "—",
    },
    {
      label: t("billing.dailyDeploys"),
      free: freePlan ? `${freePlan.deploys_per_day}` : "—",
      pro: proPlan ? `${proPlan.deploys_per_day}` : "—",
    },
    {
      label: t("billing.singleUpload"),
      free: freePlan ? formatBytes(freePlan.upload_max_bytes) : "—",
      pro: proPlan ? formatBytes(proPlan.upload_max_bytes) : "—",
    },
    {
      label: t("billing.versionRetention"),
      free: freePlan ? `${freePlan.deployment_keep_count}` : "—",
      pro: proPlan ? `${proPlan.deployment_keep_count}` : "—",
    },
    {
      label: t("billing.logRetention"),
      free: freePlan ? `${freePlan.logs_retention_days}` : "—",
      pro: proPlan ? `${proPlan.logs_retention_days}` : "—",
    },
  ];

  if (loading || !account) {
    return (
      <div className="min-h-screen bg-background text-foreground relative">
        <div className="fixed inset-0 bg-microdots pointer-events-none" />
        <Nav />
        <main className="mx-auto max-w-5xl px-6 py-10">
          <div className="h-28 rounded-xl bg-muted/40 animate-pulse" />
          <div className="mt-6 h-96 rounded-xl bg-muted/40 animate-pulse" />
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
        <main className="mx-auto w-full max-w-5xl flex-1 px-6 pb-16 pt-9">
          <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
            <div>
              <Breadcrumbs
                items={[
                  { label: t("nav.dashboard"), to: "/dashboard" },
                  { label: t("account.breadcrumb.account"), to: "/account" },
                  { label: t("billing.breadcrumb.billing") },
                ]}
              />
              <h1 className="mt-3 text-[28px] font-semibold tracking-tight text-foreground">
                {t("billing.title")}
              </h1>
              <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[12px] text-muted-foreground">
                <span>{account.email}</span>
                <span className="text-border">·</span>
                <PlanBadge plan={account.plan} />
              </div>
            </div>
            <button
              type="button"
              onClick={() => navigate(-1)}
              className="group inline-flex items-center gap-1 font-mono text-[12px] text-muted-foreground transition hover:text-foreground"
            >
              {t("billing.back")}
              <ArrowUpRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
            </button>
          </div>

          <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
            <div className="space-y-5">
              <Section
                title={t("billing.currentPlan")}
                description={
                  isPro
                    ? t("billing.proExpiry", { date: formatDate(account.plan_expires_at) })
                    : t("billing.currentFreePlan")
                }
              >
                <div className="grid gap-4 sm:grid-cols-3">
                  <div>
                    <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
                      {t("billing.plan")}
                    </div>
                    <div className="mt-1 font-mono text-sm text-foreground">
                      {account.plan === "pro" ? t("dashboard.planPro") : t("dashboard.planFree")}
                    </div>
                  </div>
                  <div>
                    <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
                      {t("billing.projects")}
                    </div>
                    <div className="mt-1 font-mono text-sm text-foreground">
                      {projects.length} / {activePlan?.project_limit ?? "—"}
                    </div>
                  </div>
                  <div>
                    <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
                      {t("billing.deploysToday")}
                    </div>
                    <div className="mt-1 font-mono text-sm text-foreground">
                      {account.deploys_today} / {activePlan?.deploys_per_day ?? "—"}
                    </div>
                  </div>
                </div>
              </Section>

              <Section
                title={t("billing.planComparison")}
                description={t("billing.planComparisonDesc")}
              >
                <div className="overflow-hidden rounded-lg border border-border/60">
                  <div className="grid grid-cols-[1.1fr_1fr_1fr] border-b border-border/60 bg-surface/50 px-3 py-2 font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
                    <span>{t("billing.feature")}</span>
                    <span>Free</span>
                    <span>Pro</span>
                  </div>
                  {compareRows.map((row) => (
                    <div
                      key={row.label}
                      className="grid grid-cols-[1.1fr_1fr_1fr] border-b border-border/50 px-3 py-3 text-sm last:border-b-0"
                    >
                      <span className="text-muted-foreground">{row.label}</span>
                      <span className="font-mono text-xs">{row.free}</span>
                      <span className="font-mono text-xs text-foreground">{row.pro}</span>
                    </div>
                  ))}
                  <div className="grid grid-cols-[1.1fr_1fr_1fr] border-b border-border/50 px-3 py-3 text-sm">
                    <span className="text-muted-foreground">{t("billing.customSubdomain")}</span>
                    <BoolValue enabled={Boolean(freePlan?.allow_custom_subdomain)} />
                    <BoolValue enabled={Boolean(proPlan?.allow_custom_subdomain)} />
                  </div>
                  <div className="grid grid-cols-[1.1fr_1fr_1fr] border-b border-border/50 px-3 py-3 text-sm">
                    <span className="text-muted-foreground">{t("billing.customDomain")}</span>
                    <BoolValue enabled={Boolean(freePlan?.allow_custom_domain)} />
                    <BoolValue enabled={Boolean(proPlan?.allow_custom_domain)} />
                  </div>
                  <div className="grid grid-cols-[1.1fr_1fr_1fr] border-b border-border/50 px-3 py-3 text-sm">
                    <span className="text-muted-foreground">{t("billing.versionRollback")}</span>
                    <BoolValue enabled={Boolean(freePlan?.allow_rollback)} />
                    <BoolValue enabled={Boolean(proPlan?.allow_rollback)} />
                  </div>
                  <div className="grid grid-cols-[1.1fr_1fr_1fr] border-b border-border/50 px-3 py-3 text-sm">
                    <span className="text-muted-foreground">{t("billing.passwordAccess")}</span>
                    <BoolValue enabled={Boolean(freePlan?.allow_password_access)} />
                    <BoolValue enabled={Boolean(proPlan?.allow_password_access)} />
                  </div>
                  <div className="grid grid-cols-[1.1fr_1fr_1fr] px-3 py-3 text-sm">
                    <span className="text-muted-foreground">{t("billing.hideAttribution")}</span>
                    <BoolValue enabled={!freePlan?.show_attribution_badge} />
                    <BoolValue enabled={!proPlan?.show_attribution_badge} />
                  </div>
                </div>
              </Section>
            </div>

            <aside className="space-y-5">
              <Section
                title={isPro ? t("billing.renewPro") : t("billing.upgradeToPro")}
                description={
                  isPro
                    ? t("billing.proExpiryDesc", { date: formatDate(account.plan_expires_at) })
                    : t("billing.unlockFeatures")
                }
                action={
                  <BillingPeriodSwitch value={billingPeriod} onChange={setBillingPeriod} t={t} />
                }
              >
                <div className="space-y-3 text-sm">
                  <ProFeature>{t("billing.customSubdomain")}</ProFeature>
                  <ProFeature>{t("billing.customDomain")}</ProFeature>
                  <ProFeature>{t("billing.versionRollback")}</ProFeature>
                  <ProFeature>{t("billing.passwordAccess")}</ProFeature>
                  <ProFeature>{t("billing.hideAttribution")}</ProFeature>
                </div>
                <div className="relative mt-6 rounded-lg border border-border/70 bg-surface/35 px-5 py-4">
                  {isPromoActive && proPlan?.promo_active && (
                    <span className="absolute right-5 top-0 -translate-y-[58%] rounded-full border border-foreground/15 bg-foreground px-3 py-1.5 text-[11px] font-semibold leading-none text-background shadow-sm">
                      {t("billing.promoBadge")}
                    </span>
                  )}
                  <div className="flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className="font-mono text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
                        {t("billing.proPlan")}
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="flex items-end justify-end gap-1.5">
                        <span className="font-mono text-[28px] font-semibold leading-none text-foreground">
                          {proPrice}
                        </span>
                        <span className="pb-0.5 text-sm text-muted-foreground">
                          {billingPeriod === "yearly"
                            ? t("billing.perYear")
                            : t("billing.perMonth")}
                        </span>
                      </div>
                      {proOriginalPrice && (
                        <div className="mt-1 font-mono text-xs text-muted-foreground/45 line-through">
                          {proOriginalPrice}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
                {paymentOptions.length > 0 && (
                  <div className="mt-4 space-y-2">
                    <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
                      {t("billing.paymentMethod")}
                    </div>
                    <div className="grid gap-2">
                      {paymentOptions.map((option) => (
                        <button
                          key={option.provider}
                          type="button"
                          onClick={() => setSelectedProvider(option.provider)}
                          className={`flex items-center justify-between gap-3 rounded-lg border px-3 py-2.5 text-left transition ${
                            selectedProvider === option.provider
                              ? "border-foreground bg-foreground/5"
                              : "border-border/70 bg-surface/40 hover:border-border-strong"
                          }`}
                        >
                          <span className="flex min-w-0 items-center gap-2.5">
                            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border bg-background text-foreground">
                              <WalletCards className="h-3.5 w-3.5" />
                            </span>
                            <span className="min-w-0">
                              <span className="block text-[13px] font-medium text-foreground">
                                {option.name}
                              </span>
                              <span className="block text-[11px] text-muted-foreground">
                                {option.provider === "zpay"
                                  ? t("billing.zpayConverted")
                                  : t("billing.creemCheckout")}
                              </span>
                            </span>
                          </span>
                          <span className="shrink-0 font-mono text-xs text-foreground">
                            {formatMoney(
                              option.pay_amount_cents,
                              option.provider === "zpay" ? "CNY" : option.pay_currency,
                            )}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                <button
                  type="button"
                  onClick={startCheckout}
                  disabled={creatingOrder || !selectedPaymentOption}
                  className="mt-5 inline-flex h-9 w-full items-center justify-center gap-2 rounded-md bg-foreground px-3.5 text-[13px] font-medium text-background transition hover:bg-foreground/90 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {creatingOrder && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {creatingOrder ? t("billing.creatingOrder") : actionLabel}
                </button>
              </Section>

              <Section title={t("billing.redeemCode")} description={t("billing.redeemCodeDesc")}>
                <form onSubmit={redeem} className="space-y-2">
                  <input
                    value={redeemCode}
                    onChange={(event) => setRedeemCode(event.target.value)}
                    placeholder={t("billing.redeemPlaceholder")}
                    className="h-9 w-full rounded-md border border-border bg-surface/60 px-3 text-sm outline-none transition focus:border-border-strong"
                  />
                  <button
                    disabled={redeeming || !redeemCode.trim()}
                    className="inline-flex h-9 w-full items-center justify-center gap-2 rounded-md border border-border bg-surface/70 px-3.5 text-[13px] font-medium text-foreground transition hover:bg-muted/40 disabled:opacity-40"
                  >
                    {redeeming && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    {redeeming ? t("billing.redeeming") : t("billing.redeem")}
                  </button>
                </form>
              </Section>
            </aside>
          </div>
        </main>
        <SiteFooter />
      </div>
      {checkoutOpen && checkout && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/72 px-4 backdrop-blur-md">
          <div className="w-full max-w-[360px] rounded-2xl border border-border bg-card p-5 shadow-[0_28px_90px_-34px_rgba(0,0,0,0.72)]">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-semibold text-foreground">{actionLabel}</h2>
                  <PlanBadge plan="pro" />
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setCheckoutOpen(false);
                  setCloseCountdown(null);
                }}
                className="flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition hover:bg-muted/50 hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-5 flex items-center justify-between gap-3 rounded-lg border border-border/60 bg-surface/40 px-3 py-2.5">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#1677ff] font-mono text-[13px] font-semibold text-white shadow-[0_6px_16px_-10px_rgba(22,119,255,0.75)]">
                  {t("billing.alipay").charAt(0)}
                </span>
                <div className="min-w-0">
                  <div className="text-[13px] font-medium text-foreground">
                    {checkout.provider === "zpay" ? t("billing.alipay") : checkout.provider}
                  </div>
                  <div className="mt-0.5 text-[11px] text-muted-foreground">
                    {checkout.provider === "zpay"
                      ? t("billing.scanToPay")
                      : t("billing.creemCheckout")}
                  </div>
                </div>
              </div>
              <CheckCircle2 className="h-4 w-4 shrink-0 text-muted-foreground" />
            </div>

            <div className="mt-4 flex justify-center rounded-xl border border-border/70 bg-white p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.9)]">
              {checkout.status === "paid" ? (
                <div className="flex h-[200px] w-[200px] flex-col items-center justify-center text-neutral-950">
                  <CheckCircle2 className="h-10 w-10" />
                  <span className="mt-3 text-sm font-medium">{t("billing.paymentSuccess")}</span>
                  {closeCountdown !== null && (
                    <span className="mt-2 text-xs text-neutral-500">
                      {t("billing.autoCloseCountdown", { count: closeCountdown })}
                    </span>
                  )}
                </div>
              ) : checkout.qr_code ? (
                <QRCodeSVG value={checkout.qr_code} size={200} level="M" />
              ) : checkout.qr_image ? (
                <img
                  src={checkout.qr_image}
                  alt={t("billing.paymentQrCode")}
                  className="h-[200px] w-[200px]"
                />
              ) : (
                <div className="flex h-[200px] w-[200px] items-center justify-center text-neutral-500">
                  <Loader2 className="h-5 w-5 animate-spin" />
                </div>
              )}
            </div>

            <div className="mt-4 border-t border-border/60 pt-3">
              <div className="flex items-center justify-between gap-3 text-xs">
                <span className="text-muted-foreground">{t("billing.orderNumber")}</span>
                <span className="truncate font-mono text-muted-foreground">
                  {checkout.out_trade_no}
                </span>
              </div>
              <div className="mt-2.5 flex items-center justify-between gap-3 text-xs">
                <span className="text-muted-foreground">{t("billing.paymentAmount")}</span>
                <span className="font-mono text-foreground">
                  {formatMoney(
                    checkout.pay_amount_cents,
                    checkout.provider === "zpay" ? "CNY" : checkout.pay_currency,
                  )}
                </span>
              </div>
              <div className="mt-2.5 flex items-center justify-between gap-3 text-xs">
                <span className="text-muted-foreground">{t("billing.status")}</span>
                <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                  {checkout.status === "pending" && <Loader2 className="h-3 w-3 animate-spin" />}
                  {checkout.status === "paid"
                    ? t("billing.statusPaid")
                    : t("billing.statusPending")}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
