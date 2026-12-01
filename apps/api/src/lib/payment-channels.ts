import { VnextError, createId } from "@vnext/shared";
import { paymentChannels, systemSettings } from "@vnext/shared/db/schema";
import { asc, eq } from "drizzle-orm";
import type { Env } from "../types.js";
import { createDb } from "./db.js";

export type PaymentProvider = "creem" | "zpay";
export type PaymentMethod = "checkout" | "alipay";

export type PaymentChannel = {
  id: string;
  provider: PaymentProvider;
  name: string;
  enabled: boolean;
  isDefault: boolean;
  payCurrency: "USD" | "CNY";
  supportedMethods: PaymentMethod[];
  config: PaymentChannelConfig;
  sortOrder: number;
  createdAt: Date;
  updatedAt: Date;
};

export type PaymentChannelConfig = {
  environment?: "test" | "production";
  api_key?: string;
  product_id?: string;
  product_id_monthly?: string;
  product_id_yearly?: string;
  webhook_secret?: string;
  success_path?: string;
  cancel_path?: string;
  api_url?: string;
  pid?: string;
  key?: string;
  usd_cny_rate?: number;
};

export const DEFAULT_USD_CNY_RATE = 6;

export async function listPaymentChannels(env: Env): Promise<PaymentChannel[]> {
  await ensureDefaultPaymentChannels(env);
  const rows = await createDb(env)
    .select()
    .from(paymentChannels)
    .orderBy(asc(paymentChannels.sortOrder), asc(paymentChannels.id));
  return rows.map(toPaymentChannel);
}

export async function listEnabledPaymentChannels(env: Env): Promise<PaymentChannel[]> {
  return (await listPaymentChannels(env)).filter((channel) => channel.enabled);
}

export async function requirePaymentChannel(
  env: Env,
  provider: PaymentProvider | undefined,
): Promise<PaymentChannel> {
  const enabled = await listEnabledPaymentChannels(env);
  if (enabled.length === 0) {
    throw new VnextError("PAYMENT_CONFIG_MISSING", "Payment provider is not configured.");
  }
  const selected =
    (provider ? enabled.find((channel) => channel.provider === provider) : undefined) ??
    enabled.find((channel) => channel.isDefault) ??
    enabled[0];
  if (!selected) {
    throw new VnextError("PAYMENT_CONFIG_MISSING", "Payment provider is not configured.");
  }
  return selected;
}

export async function updatePaymentChannel(
  env: Env,
  provider: PaymentProvider,
  input: {
    name?: string;
    enabled?: boolean;
    isDefault?: boolean;
    config?: PaymentChannelConfig;
    sortOrder?: number;
  },
) {
  await ensureDefaultPaymentChannels(env);
  const now = new Date();
  const existing = (await listPaymentChannels(env)).find(
    (channel) => channel.provider === provider,
  );
  if (!existing) {
    throw new VnextError("NOT_FOUND", "Payment channel not found.");
  }
  const config = sanitizeConfig(provider, { ...existing.config, ...(input.config ?? {}) });
  const db = createDb(env);
  if (input.isDefault === true) {
    await db.update(paymentChannels).set({ isDefault: false, updatedAt: now });
  }
  await db
    .update(paymentChannels)
    .set({
      name: input.name?.trim() || existing.name,
      enabled: input.enabled ?? existing.enabled,
      isDefault: input.isDefault ?? existing.isDefault,
      configJson: config,
      sortOrder: input.sortOrder ?? existing.sortOrder,
      updatedAt: now,
    })
    .where(eq(paymentChannels.provider, provider));
  return requireStoredPaymentChannel(env, provider);
}

export function convertUsdToCnyCents(usdCents: number, rate = DEFAULT_USD_CNY_RATE) {
  return Math.round(usdCents * rate);
}

export function paymentMethodForProvider(provider: PaymentProvider): PaymentMethod {
  return provider === "zpay" ? "alipay" : "checkout";
}

async function ensureDefaultPaymentChannels(env: Env) {
  const db = createDb(env);
  const rows = await db.select({ id: paymentChannels.id }).from(paymentChannels).limit(1);
  if (rows.length > 0) return;
  const now = new Date();
  const legacyZpay = await readLegacyZpayConfig(env);
  await db.insert(paymentChannels).values([
    {
      id: createId("pch"),
      provider: "creem",
      name: "Creem",
      enabled: false,
      isDefault: true,
      payCurrency: "USD",
      supportedMethodsJson: ["checkout"],
      configJson: {
        environment: "test",
        api_key: "",
        product_id: "",
        success_path: "/account/billing?payment=success",
        cancel_path: "/account/billing?payment=cancelled",
        webhook_secret: "",
      },
      sortOrder: 10,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: createId("pch"),
      provider: "zpay",
      name: "ZPAY",
      enabled: Boolean(legacyZpay.pid && legacyZpay.key),
      isDefault: false,
      payCurrency: "CNY",
      supportedMethodsJson: ["alipay"],
      configJson: sanitizeConfig("zpay", legacyZpay),
      sortOrder: 20,
      createdAt: now,
      updatedAt: now,
    },
  ]);
}

async function readLegacyZpayConfig(env: Env): Promise<PaymentChannelConfig> {
  const [setting] = await createDb(env)
    .select({ valueJson: systemSettings.valueJson })
    .from(systemSettings)
    .where(eq(systemSettings.key, "billing.zpay"))
    .limit(1);
  const value = setting?.valueJson as Partial<PaymentChannelConfig> | null;
  return {
    api_url: value?.api_url || "https://zpayz.cn/mapi.php",
    pid: value?.pid || "",
    key: value?.key || "",
    usd_cny_rate:
      typeof value?.usd_cny_rate === "number" && Number.isFinite(value.usd_cny_rate)
        ? value.usd_cny_rate
        : DEFAULT_USD_CNY_RATE,
  };
}

async function requireStoredPaymentChannel(env: Env, provider: PaymentProvider) {
  const channel = (await listPaymentChannels(env)).find((item) => item.provider === provider);
  if (!channel) {
    throw new VnextError("NOT_FOUND", "Payment channel not found.");
  }
  return channel;
}

function toPaymentChannel(row: typeof paymentChannels.$inferSelect): PaymentChannel {
  return {
    id: row.id,
    provider: readProvider(row.provider),
    name: row.name,
    enabled: row.enabled,
    isDefault: row.isDefault,
    payCurrency: row.payCurrency === "CNY" ? "CNY" : "USD",
    supportedMethods: readPaymentMethods(row.supportedMethodsJson),
    config: sanitizeConfig(readProvider(row.provider), row.configJson as PaymentChannelConfig),
    sortOrder: row.sortOrder,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function readProvider(value: string): PaymentProvider {
  if (value === "creem" || value === "zpay") return value;
  throw new VnextError("PAYMENT_CONFIG_MISSING", "Unsupported payment provider.");
}

function readPaymentMethods(value: unknown): PaymentMethod[] {
  const items = Array.isArray(value) ? value : [];
  const methods = items.filter(
    (item): item is PaymentMethod => item === "checkout" || item === "alipay",
  );
  return methods.length ? methods : ["checkout"];
}

function sanitizeConfig(
  provider: PaymentProvider,
  value: PaymentChannelConfig,
): PaymentChannelConfig {
  if (provider === "creem") {
    return {
      environment: value.environment === "production" ? "production" : "test",
      api_key: value.api_key || "",
      product_id: value.product_id || "",
      product_id_monthly: value.product_id_monthly || "",
      product_id_yearly: value.product_id_yearly || "",
      webhook_secret: value.webhook_secret || "",
      success_path: value.success_path || "/account/billing?payment=success",
      cancel_path: value.cancel_path || "/account/billing?payment=cancelled",
    };
  }
  return {
    api_url: value.api_url || "https://zpayz.cn/mapi.php",
    pid: value.pid || "",
    key: value.key || "",
    usd_cny_rate:
      typeof value.usd_cny_rate === "number" && Number.isFinite(value.usd_cny_rate)
        ? value.usd_cny_rate
        : DEFAULT_USD_CNY_RATE,
  };
}
