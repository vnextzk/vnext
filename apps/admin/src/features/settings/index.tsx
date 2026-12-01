import { Header } from "@/components/layout/header";
import { Main } from "@/components/layout/main";
import { ProfileDropdown } from "@/components/profile-dropdown";
import { ThemeSwitch } from "@/components/theme-switch";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  type CommunityEntrySettings,
  type MaintenanceSettings,
  type RateLimitSettings,
  type RegistrationSettings,
  getCommunityEntrySettings,
  getDeployLimitSettings,
  getMaintenanceSettings,
  getRateLimitSettings,
  getRegistrationSettings,
  updateCommunityEntrySettings,
  updateDeployLimitSettings,
  updateMaintenanceSettings,
  updateRateLimitSettings,
  updateRegistrationSettings,
} from "@/lib/admin-api";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

function BasicSettings() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();

  const { data: maintenance, isLoading: loadingM } = useQuery({
    queryKey: ["admin-settings-maintenance"],
    queryFn: getMaintenanceSettings,
  });

  const { data: registration, isLoading: loadingR } = useQuery({
    queryKey: ["admin-settings-registration"],
    queryFn: getRegistrationSettings,
  });

  const [maintForm, setMaintForm] = useState({ enabled: false, retry_after_seconds: 300 });
  const [regEnabled, setRegEnabled] = useState(true);
  const [maintDirty, setMaintDirty] = useState(false);
  const [regDirty, setRegDirty] = useState(false);

  useEffect(() => {
    if (maintenance) {
      setMaintForm({
        enabled: maintenance.enabled,
        retry_after_seconds: maintenance.retry_after_seconds,
      });
      setMaintDirty(false);
    }
  }, [maintenance]);

  useEffect(() => {
    if (registration) {
      setRegEnabled(registration.enabled);
      setRegDirty(false);
    }
  }, [registration]);

  const maintMutation = useMutation({
    mutationFn: () => updateMaintenanceSettings(maintForm),
    onSuccess: () => {
      toast.success(t("settings.toast.maintenanceUpdated"));
      queryClient.invalidateQueries({ queryKey: ["admin-settings-maintenance"] });
      setMaintDirty(false);
    },
    onError: () => toast.error(t("settings.toast.failed")),
  });

  const regMutation = useMutation({
    mutationFn: () => updateRegistrationSettings({ enabled: regEnabled }),
    onSuccess: () => {
      toast.success(t("settings.toast.registrationUpdated"));
      queryClient.invalidateQueries({ queryKey: ["admin-settings-registration"] });
      setRegDirty(false);
    },
    onError: () => toast.error(t("settings.toast.failed")),
  });

  if (loadingM || loadingR) return <Skeleton className="h-64" />;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>{t("settings.maintenance.title")}</CardTitle>
          <CardDescription>{t("settings.maintenance.description")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between">
            <Label>{t("settings.maintenance.enabled")}</Label>
            <Switch
              checked={maintForm.enabled}
              onCheckedChange={(v) => {
                setMaintForm((p) => ({ ...p, enabled: v }));
                setMaintDirty(true);
              }}
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">{t("settings.maintenance.retryAfter")}</Label>
            <Input
              type="number"
              value={maintForm.retry_after_seconds}
              onChange={(e) => {
                setMaintForm((p) => ({ ...p, retry_after_seconds: Number(e.target.value) }));
                setMaintDirty(true);
              }}
            />
            <p className="text-xs text-muted-foreground">
              {t("settings.maintenance.retryAfterHint")}
            </p>
          </div>
          <Button
            disabled={!maintDirty || maintMutation.isPending}
            onClick={() => maintMutation.mutate()}
            loading={maintMutation.isPending}
          >
            {t("common.save")}
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("settings.registration.title")}</CardTitle>
          <CardDescription>{t("settings.registration.description")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between">
            <Label>{t("settings.registration.enabled")}</Label>
            <Switch
              checked={regEnabled}
              onCheckedChange={(v) => {
                setRegEnabled(v);
                setRegDirty(true);
              }}
            />
          </div>
          <Button
            disabled={!regDirty || regMutation.isPending}
            onClick={() => regMutation.mutate()}
            loading={regMutation.isPending}
          >
            {t("common.save")}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}

function RateLimitSettingsPanel() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ["admin-settings-rate-limits"],
    queryFn: getRateLimitSettings,
  });

  const [form, setForm] = useState<RateLimitSettings>({
    register_per_minute: 5,
    login_per_minute: 10,
    email_code_per_minute: 5,
    email_code_per_day: 5,
    email_code_validity_minutes: 5,
    deploy_per_minute: 10,
    order_payment_timeout_minutes: 15,
  });
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    if (data) {
      setForm(data);
      setDirty(false);
    }
  }, [data]);

  const mutation = useMutation({
    mutationFn: () => updateRateLimitSettings(form),
    onSuccess: () => {
      toast.success(t("settings.toast.rateLimitSaved"));
      queryClient.invalidateQueries({ queryKey: ["admin-settings-rate-limits"] });
      setDirty(false);
    },
    onError: () => toast.error(t("toast.saveFailed")),
  });

  const set = <K extends keyof RateLimitSettings>(key: K, value: RateLimitSettings[K]) => {
    setForm((p) => ({ ...p, [key]: value }));
    setDirty(true);
  };

  if (isLoading) return <Skeleton className="h-64" />;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>{t("settings.rateLimit.title")}</CardTitle>
          <CardDescription>{t("settings.rateLimit.description")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label className="text-xs">{t("settings.rateLimit.registerPerMinute")}</Label>
              <Input
                type="number"
                value={form.register_per_minute}
                onChange={(e) => set("register_per_minute", Number(e.target.value))}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">{t("settings.rateLimit.loginPerMinute")}</Label>
              <Input
                type="number"
                value={form.login_per_minute}
                onChange={(e) => set("login_per_minute", Number(e.target.value))}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">{t("settings.rateLimit.emailCodePerMinute")}</Label>
              <Input
                type="number"
                value={form.email_code_per_minute}
                onChange={(e) => set("email_code_per_minute", Number(e.target.value))}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">{t("settings.rateLimit.deployPerMinute")}</Label>
              <Input
                type="number"
                value={form.deploy_per_minute}
                onChange={(e) => set("deploy_per_minute", Number(e.target.value))}
              />
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("settings.rateLimit.emailAndPayment")}</CardTitle>
          <CardDescription>{t("settings.rateLimit.emailAndPaymentDesc")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label className="text-xs">{t("settings.rateLimit.emailCodeValidity")}</Label>
              <Input
                type="number"
                value={form.email_code_validity_minutes}
                onChange={(e) => set("email_code_validity_minutes", Number(e.target.value))}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">{t("settings.rateLimit.emailCodeDailyLimit")}</Label>
              <Input
                type="number"
                value={form.email_code_per_day}
                onChange={(e) => set("email_code_per_day", Number(e.target.value))}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">{t("settings.rateLimit.orderPaymentTimeout")}</Label>
              <Input
                type="number"
                value={form.order_payment_timeout_minutes}
                onChange={(e) => set("order_payment_timeout_minutes", Number(e.target.value))}
              />
            </div>
          </div>
          <Button
            disabled={!dirty || mutation.isPending}
            onClick={() => mutation.mutate()}
            loading={mutation.isPending}
          >
            {t("common.save")}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}

function DeployLimitSettings() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const bytesPerMb = 1024 * 1024;

  const { data, isLoading } = useQuery({
    queryKey: ["admin-settings-deploy-limits"],
    queryFn: getDeployLimitSettings,
  });

  const [form, setForm] = useState({
    unpacked_max_mb: 0,
    max_file_count: 0,
    max_single_file_mb: 0,
  });
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    if (data) {
      setForm({
        unpacked_max_mb: bytesToMb(data.unpacked_max_bytes),
        max_file_count: data.max_file_count,
        max_single_file_mb: bytesToMb(data.max_single_file_bytes),
      });
      setDirty(false);
    }
  }, [data]);

  const mutation = useMutation({
    mutationFn: () =>
      updateDeployLimitSettings({
        unpacked_max_bytes: mbToBytes(form.unpacked_max_mb),
        max_file_count: form.max_file_count,
        max_single_file_bytes: mbToBytes(form.max_single_file_mb),
      }),
    onSuccess: () => {
      toast.success(t("settings.toast.deployLimitSaved"));
      queryClient.invalidateQueries({ queryKey: ["admin-settings-deploy-limits"] });
      setDirty(false);
    },
    onError: () => toast.error(t("toast.saveFailed")),
  });

  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => {
    setForm((p) => ({ ...p, [key]: value }));
    setDirty(true);
  };

  const bytesToMb = (bytes: number) => Math.round((bytes / bytesPerMb) * 100) / 100;
  const mbToBytes = (mb: number) => Math.round(mb * bytesPerMb);

  if (isLoading) return <Skeleton className="h-64" />;

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("settings.deployLimits.title")}</CardTitle>
        <CardDescription>{t("settings.deployLimits.description")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <Label className="text-xs">{t("settings.deployLimits.unpackedMaxMb")}</Label>
            <Input
              type="number"
              min={1}
              step={1}
              value={form.unpacked_max_mb}
              onChange={(e) => set("unpacked_max_mb", Number(e.target.value))}
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">{t("settings.deployLimits.maxFileCount")}</Label>
            <Input
              type="number"
              value={form.max_file_count}
              onChange={(e) => set("max_file_count", Number(e.target.value))}
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">{t("settings.deployLimits.maxSingleFileMb")}</Label>
            <Input
              type="number"
              min={1}
              step={1}
              value={form.max_single_file_mb}
              onChange={(e) => set("max_single_file_mb", Number(e.target.value))}
            />
          </div>
        </div>
        <Button
          disabled={!dirty || mutation.isPending}
          onClick={() => mutation.mutate()}
          loading={mutation.isPending}
        >
          {t("common.save")}
        </Button>
      </CardContent>
    </Card>
  );
}

function CommunityEntrySettingsPanel() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ["admin-settings-community-entry"],
    queryFn: getCommunityEntrySettings,
  });

  const [form, setForm] = useState<CommunityEntrySettings>({
    discord_invite_url: data?.discord_invite_url ?? "",
    qq_group_url: data?.qq_group_url ?? "",
  });
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    if (data) {
      setForm({
        discord_invite_url: data.discord_invite_url ?? "",
        qq_group_url: data.qq_group_url ?? "",
      });
      setDirty(false);
    }
  }, [data]);

  const set = (key: keyof CommunityEntrySettings, value: string) => {
    setForm((previous) => ({ ...previous, [key]: value }));
    setDirty(true);
  };

  const mutation = useMutation({
    mutationFn: () =>
      updateCommunityEntrySettings({
        discord_invite_url: form.discord_invite_url || null,
        qq_group_url: form.qq_group_url || null,
      }),
    onSuccess: () => {
      toast.success(t("settings.toast.communitySaved"));
      queryClient.invalidateQueries({ queryKey: ["admin-settings-community-entry"] });
      setDirty(false);
    },
    onError: () => toast.error(t("toast.saveFailed")),
  });

  if (isLoading) return <Skeleton className="h-32" />;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>{t("settings.community.title")}</CardTitle>
          <CardDescription>{t("settings.community.description")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1.5">
            <Label className="text-xs">{t("settings.community.qqGroupUrl")}</Label>
            <Input
              placeholder="https://qm.qq.com/..."
              value={form.qq_group_url ?? ""}
              onChange={(e) => set("qq_group_url", e.target.value)}
            />
          </div>
          {form.qq_group_url && (
            <div className="rounded-lg border bg-muted/20 p-4">
              <div className="text-xs text-muted-foreground">{t("settings.community.preview")}</div>
              <a
                href={form.qq_group_url}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-1 inline-flex items-center gap-2 text-sm font-medium text-blue-600 hover:underline dark:text-blue-400"
              >
                {form.qq_group_url}
              </a>
            </div>
          )}
          <div className="space-y-1.5">
            <Label className="text-xs">{t("settings.community.discordInviteUrl")}</Label>
            <Input
              placeholder="https://discord.gg/..."
              value={form.discord_invite_url ?? ""}
              onChange={(e) => set("discord_invite_url", e.target.value)}
            />
          </div>
          {form.discord_invite_url && (
            <div className="rounded-lg border bg-muted/20 p-4">
              <div className="text-xs text-muted-foreground">{t("settings.community.preview")}</div>
              <a
                href={form.discord_invite_url}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-1 inline-flex items-center gap-2 text-sm font-medium text-blue-600 hover:underline dark:text-blue-400"
              >
                {form.discord_invite_url}
              </a>
            </div>
          )}
        </CardContent>
      </Card>
      <Button
        disabled={!dirty || mutation.isPending}
        onClick={() => mutation.mutate()}
        loading={mutation.isPending}
      >
        {t("common.save")}
      </Button>
    </div>
  );
}

export function SettingsPage() {
  const { t } = useTranslation();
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
          <h1 className="text-2xl font-bold tracking-tight">{t("settings.title")}</h1>
          <p className="text-sm text-muted-foreground">{t("settings.subtitle")}</p>
        </div>
        <Tabs defaultValue="basic">
          <TabsList>
            <TabsTrigger value="basic">{t("settings.tabs.basic")}</TabsTrigger>
            <TabsTrigger value="rate-limit">{t("settings.tabs.rateLimit")}</TabsTrigger>
            <TabsTrigger value="deploy">{t("settings.tabs.deploy")}</TabsTrigger>
            <TabsTrigger value="community">{t("settings.tabs.community")}</TabsTrigger>
          </TabsList>
          <TabsContent value="basic">
            <BasicSettings />
          </TabsContent>
          <TabsContent value="rate-limit">
            <RateLimitSettingsPanel />
          </TabsContent>
          <TabsContent value="deploy">
            <DeployLimitSettings />
          </TabsContent>
          <TabsContent value="community">
            <CommunityEntrySettingsPanel />
          </TabsContent>
        </Tabs>
      </Main>
    </>
  );
}
