import { Header } from "@/components/layout/header";
import { Main } from "@/components/layout/main";
import { ProfileDropdown } from "@/components/profile-dropdown";
import { ThemeSwitch } from "@/components/theme-switch";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import {
  type AdminPaymentChannel,
  fetchPaymentChannels,
  updatePaymentChannel,
} from "@/lib/admin-api";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

type ChannelForm = {
  name: string;
  enabled: boolean;
  isDefault: boolean;
  environment: "test" | "production";
  apiKey: string;
  productIdMonthly: string;
  productIdYearly: string;
  webhookSecret: string;
  successPath: string;
  cancelPath: string;
  apiUrl: string;
  pid: string;
  key: string;
  usdCnyRate: number;
};

function channelToForm(channel: AdminPaymentChannel): ChannelForm {
  return {
    name: channel.name,
    enabled: channel.enabled,
    isDefault: channel.isDefault,
    environment: channel.config.environment ?? "test",
    apiKey: "",
    productIdMonthly: channel.config.product_id_monthly ?? "",
    productIdYearly: channel.config.product_id_yearly ?? "",
    webhookSecret: "",
    successPath: channel.config.success_path ?? "/account/billing?payment=success",
    cancelPath: channel.config.cancel_path ?? "/account/billing?payment=cancelled",
    apiUrl: channel.config.api_url ?? "https://zpayz.cn/mapi.php",
    pid: channel.config.pid ?? "",
    key: "",
    usdCnyRate: channel.config.usd_cny_rate ?? 6,
  };
}

function toPayload(channel: AdminPaymentChannel, form: ChannelForm) {
  return {
    name: form.name,
    enabled: form.enabled,
    is_default: form.isDefault,
    config:
      channel.provider === "creem"
        ? {
            environment: form.environment,
            api_key: form.apiKey,
            product_id_monthly: form.productIdMonthly,
            product_id_yearly: form.productIdYearly,
            webhook_secret: form.webhookSecret,
            success_path: form.successPath,
            cancel_path: form.cancelPath,
          }
        : {
            api_url: form.apiUrl,
            pid: form.pid,
            key: form.key,
            usd_cny_rate: form.usdCnyRate,
          },
  };
}

function ChannelCard({ channel }: { channel: AdminPaymentChannel }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [form, setForm] = useState<ChannelForm>(channelToForm(channel));
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    setForm(channelToForm(channel));
    setDirty(false);
  }, [channel]);

  const mutation = useMutation({
    mutationFn: () => updatePaymentChannel(channel.provider, toPayload(channel, form)),
    onSuccess: () => {
      toast.success(t("paymentChannels.toast.saved"));
      queryClient.invalidateQueries({ queryKey: ["admin-payment-channels"] });
      setDirty(false);
    },
    onError: () => toast.error(t("toast.saveFailed")),
  });

  const set = <K extends keyof ChannelForm>(key: K, value: ChannelForm[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setDirty(true);
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between gap-3">
          <div>
            <CardTitle className="text-lg">{channel.name}</CardTitle>
            <p className="mt-1 font-mono text-xs text-muted-foreground">{channel.provider}</p>
          </div>
          <div className="flex gap-2">
            {channel.isDefault && <Badge>{t("paymentChannels.default")}</Badge>}
            <Badge variant="secondary">{channel.payCurrency}</Badge>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-1.5">
            <Label>{t("paymentChannels.name")}</Label>
            <Input value={form.name} onChange={(event) => set("name", event.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>{t("paymentChannels.status")}</Label>
            <div className="flex h-9 items-center gap-5">
              <label className="flex items-center gap-2 text-sm">
                <Switch checked={form.enabled} onCheckedChange={(value) => set("enabled", value)} />
                {t("paymentChannels.enabled")}
              </label>
              <label className="flex items-center gap-2 text-sm">
                <Switch
                  checked={form.isDefault}
                  onCheckedChange={(value) => set("isDefault", value)}
                />
                {t("paymentChannels.default")}
              </label>
            </div>
          </div>
        </div>

        {channel.provider === "creem" ? (
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-1.5">
              <Label>{t("paymentChannels.environment")}</Label>
              <Select
                value={form.environment}
                onValueChange={(value: "test" | "production") => set("environment", value)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="test">{t("paymentChannels.env.test")}</SelectItem>
                  <SelectItem value="production">{t("paymentChannels.env.production")}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Monthly Product ID</Label>
              <Input
                value={form.productIdMonthly}
                onChange={(event) => set("productIdMonthly", event.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Yearly Product ID</Label>
              <Input
                value={form.productIdYearly}
                onChange={(event) => set("productIdYearly", event.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label>{t("paymentChannels.apiKey")}</Label>
              <Input
                type="password"
                value={form.apiKey}
                onChange={(event) => set("apiKey", event.target.value)}
                placeholder={
                  channel.config.api_key_configured ? t("paymentChannels.secretConfigured") : ""
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label>{t("paymentChannels.webhookSecret")}</Label>
              <Input
                type="password"
                value={form.webhookSecret}
                onChange={(event) => set("webhookSecret", event.target.value)}
                placeholder={
                  channel.config.webhook_secret_configured
                    ? t("paymentChannels.secretConfigured")
                    : ""
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label>{t("paymentChannels.successPath")}</Label>
              <Input
                value={form.successPath}
                onChange={(event) => set("successPath", event.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label>{t("paymentChannels.cancelPath")}</Label>
              <Input
                value={form.cancelPath}
                onChange={(event) => set("cancelPath", event.target.value)}
              />
            </div>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-1.5 md:col-span-2">
              <Label>{t("paymentChannels.apiUrl")}</Label>
              <Input value={form.apiUrl} onChange={(event) => set("apiUrl", event.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>PID</Label>
              <Input value={form.pid} onChange={(event) => set("pid", event.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Key</Label>
              <Input
                type="password"
                value={form.key}
                onChange={(event) => set("key", event.target.value)}
                placeholder={
                  channel.config.key_configured ? t("paymentChannels.secretConfigured") : ""
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label>{t("paymentChannels.exchangeRate")}</Label>
              <Input
                type="number"
                step="0.01"
                value={form.usdCnyRate}
                onChange={(event) => set("usdCnyRate", Number(event.target.value))}
              />
            </div>
          </div>
        )}

        <Button disabled={!dirty || mutation.isPending} onClick={() => mutation.mutate()}>
          {t("paymentChannels.save")}
        </Button>
      </CardContent>
    </Card>
  );
}

export function PaymentChannelsPage() {
  const { t } = useTranslation();
  const { data, isLoading } = useQuery({
    queryKey: ["admin-payment-channels"],
    queryFn: fetchPaymentChannels,
  });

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
          <h1 className="text-2xl font-bold tracking-tight">{t("paymentChannels.title")}</h1>
          <p className="text-sm text-muted-foreground">{t("paymentChannels.subtitle")}</p>
        </div>
        {isLoading ? (
          <div className="grid gap-5">
            <Skeleton className="h-80" />
            <Skeleton className="h-80" />
          </div>
        ) : (
          <div className="grid gap-5">
            {data?.map((channel) => (
              <ChannelCard key={channel.id} channel={channel} />
            ))}
          </div>
        )}
      </Main>
    </>
  );
}
