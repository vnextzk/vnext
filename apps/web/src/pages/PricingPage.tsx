import { ArrowUpRight, Check, X, Sparkles } from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { Nav } from "../components/nav.js";
import { SiteFooter } from "../components/site-footer.js";
import { apiGet } from "../lib/api.js";
import { useAuth } from "../lib/auth.js";
import { formatBytes } from "../lib/format.js";

type PlanInfo = {
  code: string;
  name: string;
  price_cents: number;
  yearly_price_cents: number;
  original_price_cents: number;
  original_yearly_price_cents: number;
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

function formatMoney(amountCents: number, currency = "USD"): string {
  const val = amountCents / 100;
  const formatted = val % 1 === 0 ? val.toString() : val.toFixed(2);
  const symbol = ["CNY", "RMB"].includes(currency.toUpperCase()) ? "¥" : "$";
  return `${symbol}${formatted}`;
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
    <div className="relative inline-flex items-center rounded-full bg-surface/40 p-1 border border-border/60 backdrop-blur-md">
      <motion.div
        className="absolute h-[85%] rounded-full bg-background shadow-sm"
        layout
        transition={{ type: "spring", stiffness: 400, damping: 30 }}
        style={{
          width: "calc(50% - 4px)",
          left: value === "monthly" ? 4 : "50%",
        }}
      />
      <button
        type="button"
        onClick={() => onChange("monthly")}
        className={`relative z-10 rounded-full px-6 py-2.5 text-sm font-medium transition-colors duration-300 w-32 ${
          value === "monthly" ? "text-foreground" : "text-muted-foreground hover:text-foreground"
        }`}
      >
        {t("billing.monthly")}
      </button>
      <button
        type="button"
        onClick={() => onChange("yearly")}
        className={`relative z-10 rounded-full px-6 py-2.5 text-sm font-medium transition-colors duration-300 w-32 ${
          value === "yearly" ? "text-foreground" : "text-muted-foreground hover:text-foreground"
        }`}
      >
        {t("billing.yearly")}
      </button>
    </div>
  );
}

export function PricingPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const [plans, setPlans] = useState<PlanInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [billingPeriod, setBillingPeriod] = useState<"monthly" | "yearly">("monthly");

  useEffect(() => {
    let mounted = true;
    apiGet<{ items: PlanInfo[] }>("/api/plans")
      .then((data) => {
        if (mounted) {
          setPlans(data.items);
          setLoading(false);
        }
      })
      .catch(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const freePlan = plans.find((plan) => plan.code === "free") ?? null;
  const proPlan = plans.find((plan) => plan.code === "pro") ?? null;

  const faqs = [
    {
      question: t("pricing.faq1Q"),
      answer: t("pricing.faq1A"),
    },
    {
      question: t("pricing.faq2Q"),
      answer: t("pricing.faq2A"),
    },
    {
      question: t("pricing.faq3Q"),
      answer: t("pricing.faq3A"),
    },
    {
      question: t("pricing.faq4Q"),
      answer: t("pricing.faq4A"),
    },
  ];

  const handleAction = () => {
    navigate(user ? "/account/billing" : "/login");
  };

  const isPromoActive =
    proPlan &&
    proPlan.promo_active === true &&
    proPlan.promo_ends_at &&
    new Date(proPlan.promo_ends_at) > new Date();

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
    proPlan && typeof proAmountCents === "number" ? formatMoney(proAmountCents, proPlan.currency) : "—";
  const proOriginalPrice =
    proPlan && typeof proOriginalCents === "number" && proOriginalCents > proAmountCents!
      ? formatMoney(proOriginalCents, proPlan.currency)
      : null;
      
  const freePrice = freePlan ? formatMoney(freePlan.price_cents ?? 0, freePlan.currency) : "$0";

  return (
    <div className="min-h-screen bg-background text-foreground relative flex flex-col font-sans selection:bg-plasma/30">
      <div className="fixed inset-0 bg-microdots pointer-events-none opacity-40 dark:opacity-15" />
      <div className="fixed inset-0 bg-[radial-gradient(circle_at_top,rgba(0,0,0,0.03)_0%,transparent_100%)] dark:bg-[radial-gradient(circle_at_top,#111_0%,transparent_100%)] pointer-events-none" />
      
      {/* Intense Top Glow */}
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[800px] h-[400px] opacity-[0.08] dark:opacity-20 pointer-events-none mix-blend-multiply dark:mix-blend-screen" style={{ background: "radial-gradient(ellipse at top, var(--color-plasma) 0%, transparent 70%)" }} />

      <Nav />

      <main className="flex-1 relative z-10 w-full overflow-hidden">
        <section className="relative pt-32 pb-16 px-6 max-w-7xl mx-auto text-center flex flex-col items-center">
          <motion.div
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, ease: "easeOut" }}
          >
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-surface/50 border border-border text-foreground/70 font-mono text-xs mb-8 shadow-sm backdrop-blur-sm">
              <Sparkles className="w-3.5 h-3.5 text-plasma" />
              {t("pricing.heroBadge")}
            </div>
            <h1 className="text-5xl md:text-8xl font-bold tracking-tighter mb-6 text-transparent bg-clip-text bg-gradient-to-b from-foreground to-foreground/60 pb-2">
              {t("pricing.heroTitle")}
            </h1>
            <p className="text-lg md:text-xl text-muted-foreground max-w-2xl mx-auto leading-relaxed mb-12">
              {t("pricing.heroSubtitle")}
            </p>
          </motion.div>
          
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.5, delay: 0.2 }}
          >
            <BillingPeriodSwitch value={billingPeriod} onChange={setBillingPeriod} t={t} />
          </motion.div>
        </section>

        <section className="relative px-6 pb-32 mx-auto max-w-6xl w-full">
          <div className="grid md:grid-cols-2 gap-8 max-w-5xl mx-auto items-stretch">
            
            {/* Free Tier Card (Ultra-Clean) */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.2 }}
              className="relative flex flex-col h-full rounded-[24px] bg-card border border-border/60 p-10 shadow-sm transition-shadow hover:shadow-md"
            >
              <div className="mb-6 flex justify-between items-start gap-4">
                <div>
                  <h3 className="text-xl font-medium text-foreground mb-2">{t("pricing.freeTier")}</h3>
                  <p className="text-sm text-muted-foreground">{t("pricing.freeDesc")}</p>
                </div>
              </div>
              
              <div className="flex items-end gap-2 mb-10">
                <span className="text-5xl font-bold tracking-tighter text-foreground">{freePrice}</span>
                <span className="text-sm font-medium text-muted-foreground pb-1">/{t("billing.monthly")}</span>
              </div>
              
              <button
                onClick={handleAction}
                disabled={authLoading}
                className="w-full h-12 rounded-xl bg-surface/50 border border-border text-sm font-medium text-foreground transition-all hover:bg-surface active:scale-[0.98] disabled:opacity-50 mb-10"
              >
                {user ? t("nav.dashboard") : t("pricing.freeStart")}
              </button>

              <div className="flex-1 flex flex-col">
                <div className="text-xs font-semibold text-muted-foreground/80 uppercase tracking-widest mb-6">{t("pricing.includedFeatures")}</div>
                <ul className="space-y-4">
                  <li className="flex items-center gap-3">
                    <Check className="h-4 w-4 text-foreground/60 shrink-0" />
                    <span className="text-sm text-foreground/80">{freePlan?.project_limit ?? 3} {t("billing.projects")}</span>
                  </li>
                  <li className="flex items-center gap-3">
                    <Check className="h-4 w-4 text-foreground/60 shrink-0" />
                    <span className="text-sm text-foreground/80">{freePlan?.deploys_per_day ?? 20} {t("billing.deploysToday")}</span>
                  </li>
                  <li className="flex items-center gap-3">
                    <Check className="h-4 w-4 text-foreground/60 shrink-0" />
                    <span className="text-sm text-foreground/80">{formatBytes(freePlan?.upload_max_bytes ?? 50 * 1024 * 1024)} {t("billing.singleUpload")}</span>
                  </li>
                  <li className="flex items-center gap-3">
                    <Check className="h-4 w-4 text-foreground/60 shrink-0" />
                    <span className="text-sm text-foreground/80">{freePlan?.deployment_keep_count ?? 1} {t("pricing.deploymentHistory")}</span>
                  </li>
                </ul>
              </div>
            </motion.div>

            {/* Pro Tier Card (Refined Premium) */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.3 }}
              className="relative h-full p-[1px] rounded-[24px] bg-gradient-to-b from-plasma/60 via-border/50 to-transparent shadow-lg shadow-plasma/10 transition-shadow hover:shadow-xl hover:shadow-plasma/20"
            >
              <div className="flex flex-col h-full rounded-[23px] bg-card p-10 relative overflow-hidden">
                {/* Subtle internal gradient glow */}
                <div className="absolute top-0 right-0 w-[500px] h-[500px] bg-plasma/5 rounded-full blur-[100px] pointer-events-none -translate-y-1/2 translate-x-1/4" />
                
                <div className="mb-6 flex justify-between items-start gap-4 relative z-10">
                  <div>
                    <h3 className="text-xl font-medium text-foreground mb-2 flex items-center gap-2">
                      {proPlan?.name ?? t("pricing.proTier")}
                      <Sparkles className="h-4 w-4 text-plasma" />
                    </h3>
                    <p className="text-sm text-muted-foreground">{t("pricing.proDesc")}</p>
                  </div>
                  {isPromoActive && (
                    <div className="bg-gradient-to-r from-plasma to-plasma/80 text-white px-3 py-1 rounded-full text-[10px] font-bold tracking-wider uppercase shadow-sm shrink-0 whitespace-nowrap">
                      {t("billing.promoBadge")}
                    </div>
                  )}
                </div>
                
                <div className="flex flex-col mb-10 relative z-10">
                  <div className="flex items-end gap-2">
                    <span className="text-5xl font-bold tracking-tighter text-foreground">
                      {proPrice}
                    </span>
                    <span className="text-sm font-medium text-muted-foreground pb-1">
                      /{billingPeriod === "yearly" ? t("billing.yearly") : t("billing.monthly")}
                    </span>
                  </div>
                  <div className="h-5 mt-1">
                    {proOriginalPrice && (
                      <span className="text-sm font-medium text-plasma line-through opacity-80">
                        {proOriginalPrice}
                      </span>
                    )}
                  </div>
                </div>
                
                <button
                  onClick={handleAction}
                  disabled={authLoading}
                  className="relative z-10 w-full h-12 rounded-xl bg-plasma hover:bg-plasma/90 text-white text-sm font-bold tracking-wide transition-all active:scale-[0.98] disabled:opacity-60 mb-10 shadow-md shadow-plasma/20 flex items-center justify-center gap-2"
                >
                  {t("billing.upgradeToPro")}
                  <ArrowUpRight className="h-4 w-4" />
                </button>

                <div className="flex-1 flex flex-col relative z-10">
                  <div className="text-xs font-semibold text-plasma uppercase tracking-widest mb-6">{t("pricing.everythingInFree")}</div>
                  <ul className="space-y-4">
                    <li className="flex items-center gap-3">
                      <Check className="h-4 w-4 text-plasma shrink-0" />
                      <span className="text-sm text-foreground/90 font-medium">{proPlan?.project_limit ?? 30} {t("billing.projects")}</span>
                    </li>
                    <li className="flex items-center gap-3">
                      <Check className="h-4 w-4 text-plasma shrink-0" />
                      <span className="text-sm text-foreground/90 font-medium">{proPlan?.deploys_per_day ?? 120} {t("billing.deploysToday")}</span>
                    </li>
                    <li className="flex items-center gap-3">
                      <Check className="h-4 w-4 text-plasma shrink-0" />
                      <span className="text-sm text-foreground/90 font-medium">{t("billing.customDomain")}{t("pricing.ssl")}</span>
                    </li>
                    <li className="flex items-center gap-3">
                      <Check className="h-4 w-4 text-plasma shrink-0" />
                      <span className="text-sm text-foreground/90 font-medium">{t("billing.passwordAccess")}{t("pricing.protection")}</span>
                    </li>
                    <li className="flex items-center gap-3">
                      <Check className="h-4 w-4 text-plasma shrink-0" />
                      <span className="text-sm text-foreground/90 font-medium">{t("billing.versionRollback")}{t("pricing.capability")}</span>
                    </li>
                  </ul>
                </div>
              </div>
            </motion.div>
          </div>
        </section>

        {/* Minimal Compare Section */}
        <section className="relative px-6 py-24 max-w-5xl mx-auto border-t border-border/40">
          <div className="text-center mb-16">
            <h2 className="text-3xl font-bold tracking-tight mb-4 text-foreground">{t("pricing.compareFeatures")}</h2>
            <p className="text-muted-foreground text-lg">{t("pricing.compareDesc")}</p>
          </div>

          <div className="bg-surface/30 border border-border/50 rounded-[24px] overflow-hidden">
            <div className="grid grid-cols-3 p-6 border-b border-border/50 bg-surface/20">
              <div className="text-xs font-semibold text-muted-foreground uppercase tracking-widest">{t("pricing.coreFeatures")}</div>
              <div className="text-xs font-semibold text-muted-foreground uppercase tracking-widest text-center">{t("pricing.freeTier")}</div>
              <div className="text-xs font-semibold text-plasma uppercase tracking-widest text-center">{t("pricing.proTier")}</div>
            </div>
            
            {[
              { label: t("billing.projectQuota"), free: freePlan?.project_limit ?? 3, pro: proPlan?.project_limit ?? 30 },
              { label: t("billing.dailyDeploys"), free: freePlan?.deploys_per_day ?? 20, pro: proPlan?.deploys_per_day ?? 120 },
              { label: t("billing.singleUpload"), free: formatBytes(freePlan?.upload_max_bytes ?? 50 * 1024 * 1024), pro: formatBytes(proPlan?.upload_max_bytes ?? 200 * 1024 * 1024) },
              { label: t("billing.versionRetention"), free: freePlan?.deployment_keep_count ?? 1, pro: proPlan?.deployment_keep_count ?? 3 },
              { label: t("billing.logRetention"), free: (freePlan?.logs_retention_days ?? 7) + t("pricing.daysUnit"), pro: (proPlan?.logs_retention_days ?? 30) + t("pricing.daysUnit") },
            ].map((row, i) => (
              <div key={i} className="grid grid-cols-3 p-6 border-b border-border/30 text-sm hover:bg-surface/50 transition-colors">
                <div className="text-foreground/70">{row.label}</div>
                <div className="text-center text-muted-foreground">{row.free}</div>
                <div className="text-center text-foreground">{row.pro}</div>
              </div>
            ))}
            
            {[
              { label: t("billing.customDomain"), free: !!freePlan?.allow_custom_domain, pro: !!proPlan?.allow_custom_domain },
              { label: t("billing.passwordAccess") + t("pricing.protection"), free: !!freePlan?.allow_password_access, pro: !!proPlan?.allow_password_access },
              { label: t("billing.hideAttribution"), free: freePlan ? !freePlan.show_attribution_badge : false, pro: proPlan ? !proPlan.show_attribution_badge : true },
            ].map((row, i, arr) => (
              <div key={i} className={`grid grid-cols-3 p-6 text-sm hover:bg-surface/50 transition-colors ${i !== arr.length - 1 ? 'border-b border-border/30' : ''}`}>
                 <div className="text-foreground/70">{row.label}</div>
                 <div className={`flex justify-center ${row.free ? 'text-plasma' : 'text-muted-foreground/30'}`}>
                   {row.free ? <Check className="h-4 w-4" /> : <X className="h-4 w-4" />}
                 </div>
                 <div className={`flex justify-center ${row.pro ? 'text-plasma' : 'text-muted-foreground/30'}`}>
                   {row.pro ? <Check className="h-4 w-4" /> : <X className="h-4 w-4" />}
                 </div>
              </div>
            ))}
          </div>
        </section>

        {/* FAQ Section */}
        <section className="relative px-6 py-24 max-w-4xl mx-auto">
          <div className="text-center mb-16">
            <h2 className="text-3xl font-bold tracking-tight mb-4 text-foreground">{t("pricing.faqTitle")}</h2>
            <p className="text-muted-foreground text-lg">{t("pricing.faqDesc")}</p>
          </div>

          <div className="grid gap-6 md:grid-cols-2">
            {faqs.map((faq, i) => (
              <div
                key={i}
                className="bg-surface/30 border border-border/50 rounded-[24px] p-8 transition-colors hover:bg-surface/60"
              >
                <h3 className="font-medium text-foreground mb-3">{faq.question}</h3>
                <p className="text-muted-foreground text-sm leading-relaxed">{faq.answer}</p>
              </div>
            ))}
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
