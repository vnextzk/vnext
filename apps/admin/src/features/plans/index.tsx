import { Header } from "@/components/layout/header";
import { Main } from "@/components/layout/main";
import { ProfileDropdown } from "@/components/profile-dropdown";
import { ThemeSwitch } from "@/components/theme-switch";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { type AdminPlan, fetchPlans, updatePlan } from "@/lib/admin-api";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

interface PlanForm {
  price: number;
  yearlyPrice: number;
  originalPrice: number;
  originalYearlyPrice: number;
  promoActive: boolean;
  promoEndsAt: string;
  projectLimit: number;
  deploysPerDay: number;
  uploadMaxMb: number;
  deploymentKeepCount: number;
  logsRetentionDays: number;
  allowRollback: boolean;
  allowCustomSubdomain: boolean;
  allowCustomDomain: boolean;
  allowPasswordAccess: boolean;
  showAttributionBadge: boolean;
}

function planToForm(plan: AdminPlan): PlanForm {
  return {
    price: plan.priceCents / 100,
    yearlyPrice: plan.yearlyPriceCents / 100,
    originalPrice: (plan.originalPriceCents || plan.priceCents) / 100,
    originalYearlyPrice: (plan.originalYearlyPriceCents || plan.yearlyPriceCents) / 100,
    promoActive: plan.promoActive ?? false,
    promoEndsAt: plan.promoEndsAt ? new Date(plan.promoEndsAt).toISOString().slice(0, 16) : "",
    projectLimit: plan.projectLimit,
    deploysPerDay: plan.deploysPerDay,
    uploadMaxMb: Math.round(plan.uploadMaxBytes / (1024 * 1024)),
    deploymentKeepCount: plan.deploymentKeepCount,
    logsRetentionDays: plan.logsRetentionDays,
    allowRollback: plan.allowRollback,
    allowCustomSubdomain: plan.allowCustomSubdomain,
    allowCustomDomain: plan.allowCustomDomain,
    allowPasswordAccess: plan.allowPasswordAccess,
    showAttributionBadge: plan.showAttributionBadge,
  };
}

function formToPayload(form: PlanForm) {
  return {
    price_cents: Math.round(form.price * 100),
    yearly_price_cents: Math.round(form.yearlyPrice * 100),
    original_price_cents: Math.round(form.originalPrice * 100),
    original_yearly_price_cents: Math.round(form.originalYearlyPrice * 100),
    promo_active: form.promoActive,
    promo_ends_at: form.promoEndsAt ? new Date(form.promoEndsAt).toISOString() : null,
    project_limit: form.projectLimit,
    deploys_per_day: form.deploysPerDay,
    upload_max_bytes: form.uploadMaxMb * 1024 * 1024,
    deployment_keep_count: form.deploymentKeepCount,
    logs_retention_days: form.logsRetentionDays,
    allow_rollback: form.allowRollback,
    allow_custom_subdomain: form.allowCustomSubdomain,
    allow_custom_domain: form.allowCustomDomain,
    allow_password_access: form.allowPasswordAccess,
    show_attribution_badge: form.showAttributionBadge,
  };
}

function PlanCard({
  plan,
  badge,
  badgeVariant,
}: {
  plan: AdminPlan;
  badge: string;
  badgeVariant: "default" | "secondary";
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [form, setForm] = useState<PlanForm>(planToForm(plan));
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    setForm(planToForm(plan));
    setDirty(false);
  }, [plan]);

  const mutation = useMutation({
    mutationFn: () => updatePlan(plan.id, formToPayload(form)),
    onSuccess: () => {
      toast.success(t("plans.toast.saved", { name: plan.name }));
      queryClient.invalidateQueries({ queryKey: ["admin-plans"] });
      setDirty(false);
    },
    onError: () => toast.error(t("toast.saveFailed")),
  });

  const set = <K extends keyof PlanForm>(key: K, value: PlanForm[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setDirty(true);
  };

  return (
    <Card className="flex flex-col">
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle className="text-lg">{plan.name}</CardTitle>
          <Badge variant={badgeVariant}>{badge}</Badge>
        </div>
        <p className="text-xs text-muted-foreground font-mono">{plan.code}</p>
      </CardHeader>
      <CardContent className="flex-1 space-y-5">
        <Separator />

        <div className="space-y-3">
          <h4 className="text-sm font-medium text-muted-foreground">{t("plans.section.price")}</h4>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs">{t("plans.monthlyPrice")}</Label>
              <Input
                type="number"
                step="0.01"
                value={form.price}
                onChange={(e) => set("price", Number(e.target.value))}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">{t("plans.yearlyPrice")}</Label>
              <Input
                type="number"
                step="0.01"
                value={form.yearlyPrice}
                onChange={(e) => set("yearlyPrice", Number(e.target.value))}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">{t("plans.originalMonthlyPrice")}</Label>
              <Input
                type="number"
                step="0.01"
                value={form.originalPrice}
                onChange={(e) => set("originalPrice", Number(e.target.value))}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">{t("plans.originalYearlyPrice")}</Label>
              <Input
                type="number"
                step="0.01"
                value={form.originalYearlyPrice}
                onChange={(e) => set("originalYearlyPrice", Number(e.target.value))}
              />
            </div>
          </div>
        </div>

        <Separator />

        <div className="space-y-3">
          <h4 className="text-sm font-medium text-muted-foreground">
            {t("plans.section.features")}
          </h4>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs">{t("plans.promoActive")}</Label>
              <div className="flex h-9 items-center">
                <Switch
                  checked={form.promoActive}
                  onCheckedChange={(checked) => set("promoActive", checked)}
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">{t("plans.promoEndsAt")}</Label>
              <Input
                type="datetime-local"
                value={form.promoEndsAt}
                onChange={(e) => set("promoEndsAt", e.target.value)}
              />
            </div>
          </div>
        </div>

        <Separator />

        <div className="space-y-3">
          <h4 className="text-sm font-medium text-muted-foreground">{t("plans.section.quota")}</h4>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs">{t("plans.projectLimit")}</Label>
              <Input
                type="number"
                value={form.projectLimit}
                onChange={(e) => set("projectLimit", Number(e.target.value))}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">{t("plans.deploysPerDay")}</Label>
              <Input
                type="number"
                value={form.deploysPerDay}
                onChange={(e) => set("deploysPerDay", Number(e.target.value))}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">{t("plans.uploadMaxBytes")}</Label>
              <Input
                type="number"
                value={form.uploadMaxMb}
                onChange={(e) => set("uploadMaxMb", Number(e.target.value))}
              />
            </div>
          </div>
        </div>

        <Separator />

        <div className="space-y-3">
          <h4 className="text-sm font-medium text-muted-foreground">
            {t("plans.section.deployLogs")}
          </h4>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs">{t("plans.deploymentKeepCount")}</Label>
              <Input
                type="number"
                value={form.deploymentKeepCount}
                onChange={(e) => set("deploymentKeepCount", Number(e.target.value))}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">{t("plans.logsRetentionDays")}</Label>
              <Input
                type="number"
                value={form.logsRetentionDays}
                onChange={(e) => set("logsRetentionDays", Number(e.target.value))}
              />
            </div>
          </div>
        </div>

        <Separator />

        <div className="space-y-3">
          <h4 className="text-sm font-medium text-muted-foreground">
            {t("plans.section.features")}
          </h4>
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <Label className="text-xs">{t("plans.allowRollback")}</Label>
              <Switch
                checked={form.allowRollback}
                onCheckedChange={(v) => set("allowRollback", v)}
              />
            </div>
            <div className="flex items-center justify-between">
              <Label className="text-xs">{t("plans.allowCustomSubdomain")}</Label>
              <Switch
                checked={form.allowCustomSubdomain}
                onCheckedChange={(v) => set("allowCustomSubdomain", v)}
              />
            </div>
            <div className="flex items-center justify-between">
              <Label className="text-xs">{t("plans.allowCustomDomain")}</Label>
              <Switch
                checked={form.allowCustomDomain}
                onCheckedChange={(v) => set("allowCustomDomain", v)}
              />
            </div>
            <div className="flex items-center justify-between">
              <Label className="text-xs">{t("plans.allowPasswordAccess")}</Label>
              <Switch
                checked={form.allowPasswordAccess}
                onCheckedChange={(v) => set("allowPasswordAccess", v)}
              />
            </div>
            <div className="flex items-center justify-between">
              <Label className="text-xs">{t("plans.showAttributionBadge")}</Label>
              <Switch
                checked={form.showAttributionBadge}
                onCheckedChange={(v) => set("showAttributionBadge", v)}
              />
            </div>
          </div>
        </div>

        <div className="pt-2">
          <Button
            className="w-full"
            disabled={!dirty || mutation.isPending}
            onClick={() => mutation.mutate()}
            loading={mutation.isPending}
          >
            {t("plans.saveConfig")}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

export function PlansPage() {
  const { t } = useTranslation();
  const { data: plans, isLoading } = useQuery({
    queryKey: ["admin-plans"],
    queryFn: fetchPlans,
  });

  const freePlan = plans?.find((p) => p.code === "free");
  const proPlan = plans?.find((p) => p.code === "pro");

  return (
    <>
      <Header fixed>
        <div className="ml-auto flex items-center gap-2">
          <ThemeSwitch />
          <ProfileDropdown />
        </div>
      </Header>
      <Main>
        <div className="mb-6">
          <h1 className="text-2xl font-bold tracking-tight">{t("plans.title")}</h1>
          <p className="text-sm text-muted-foreground">{t("plans.subtitle")}</p>
        </div>
        {isLoading ? (
          <div className="grid gap-6 md:grid-cols-2">
            <Skeleton className="h-[600px]" />
            <Skeleton className="h-[600px]" />
          </div>
        ) : (
          <div className="grid gap-6 md:grid-cols-2">
            {freePlan && <PlanCard plan={freePlan} badge="Free" badgeVariant="secondary" />}
            {proPlan && <PlanCard plan={proPlan} badge="Pro" badgeVariant="default" />}
          </div>
        )}
      </Main>
    </>
  );
}
