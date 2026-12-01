import { VnextError, checkoutSchema, createId } from "@vnext/shared";
import { orders, paymentEvents, planEntitlementEvents, users } from "@vnext/shared/db/schema";
import { and, eq } from "drizzle-orm";
import { type Context, Hono } from "hono";
import { requireUser } from "../lib/auth.js";
import {
  type CreemWebhookPayload,
  createCreemCheckout,
  extractCreemWebhookData,
  verifyCreemWebhookSignature,
} from "../lib/creem.js";
import { createDb } from "../lib/db.js";
import { jsonOk } from "../lib/http.js";
import {
  type PaymentChannel,
  type PaymentMethod,
  type PaymentProvider,
  convertUsdToCnyCents,
  listEnabledPaymentChannels,
  listPaymentChannels,
  paymentMethodForProvider,
  requirePaymentChannel,
} from "../lib/payment-channels.js";
import { listPlanRows } from "../lib/plans.js";
import { applyPlanChangeSideEffects } from "../lib/route-sync.js";
import { jsonValidator } from "../lib/validation.js";
import {
  centsToMoney,
  createOutTradeNo,
  moneyToCents,
  signZpayParams,
  verifyZpaySign,
} from "../lib/zpay.js";
import type { Env, Variables } from "../types.js";

export const billingRoutes = new Hono<{ Bindings: Env; Variables: Variables }>();

type ZpayResponse = {
  code?: number | string;
  msg?: string;
  O_id?: string;
  trade_no?: string;
  payurl?: string;
  payurl2?: string;
  qrcode?: string;
  img?: string;
};

type CheckoutContext = {
  plan: Awaited<ReturnType<typeof listPlanRows>>[number];
  billingPeriod: "monthly" | "yearly";
  baseAmountCents: number;
  durationDays: number;
};

billingRoutes.get("/payment-options", requireUser, async (c) => {
  const billingPeriod = c.req.query("billing_period") === "yearly" ? "yearly" : "monthly";
  const plan = (await listPlanRows(c.env)).find((item) => item.code === "pro");
  if (!plan || plan.priceCents <= 0) {
    throw new VnextError("PAYMENT_ORDER_INVALID", "Plan cannot be purchased.");
  }
  const baseAmountCents =
    billingPeriod === "yearly" && plan.yearlyPriceCents > 0
      ? plan.yearlyPriceCents
      : plan.priceCents;
  const channels = await listEnabledPaymentChannels(c.env);
  return jsonOk(c, {
    base_amount_cents: baseAmountCents,
    base_currency: "USD",
    billing_period: billingPeriod,
    default_provider:
      channels.find((channel) => channel.isDefault)?.provider ?? channels[0]?.provider ?? null,
    items: channels.map((channel) => toPaymentOption(channel, baseAmountCents)),
  });
});

billingRoutes.post("/checkout", requireUser, jsonValidator(checkoutSchema), async (c) => {
  const user = c.get("user");
  if (!user) {
    throw new VnextError("UNAUTHORIZED", "Login required.");
  }
  const input = c.req.valid("json");
  const channel = await requirePaymentChannel(c.env, input.provider);
  const context = await buildCheckoutContext(c.env, input.billing_period, channel);
  const now = new Date();
  const outTradeNo = createOutTradeNo();
  const paymentTimeoutMinutes = Number(
    (await c.env.CONFIG.get("order_payment_timeout_minutes")) ?? "15",
  );
  const expiresAt = new Date(now.getTime() + paymentTimeoutMinutes * 60 * 1000);
  const orderId = createId("ord");
  const method = resolvePaymentMethod(channel, input.payment_method ?? input.payment_type);
  const quote = toPaymentOption(channel, context.baseAmountCents);
  const db = createDb(c.env);

  await db.insert(orders).values({
    id: orderId,
    outTradeNo,
    userId: user.id,
    planId: context.plan.id,
    plan: context.plan.code,
    billingPeriod: context.billingPeriod,
    durationDays: context.durationDays,
    amountCents: quote.pay_amount_cents,
    currency: quote.pay_currency,
    baseAmountCents: quote.base_amount_cents,
    baseCurrency: quote.base_currency,
    payAmountCents: quote.pay_amount_cents,
    payCurrency: quote.pay_currency,
    exchangeRate: quote.exchange_rate,
    provider: channel.provider,
    paymentType: method,
    status: "pending",
    expiresAt,
    createdAt: now,
    updatedAt: now,
  });

  if (channel.provider === "creem") {
    return jsonOk(
      c,
      await createCreemOrder(c, channel, {
        orderId,
        outTradeNo,
        userEmail: user.email,
        expiresAt,
        context,
        quote,
        method,
      }),
    );
  }

  return jsonOk(
    c,
    await createZpayOrder(c, channel, {
      orderId,
      outTradeNo,
      expiresAt,
      context,
      quote,
      method,
    }),
  );
});

billingRoutes.get("/orders/:orderId", requireUser, async (c) => {
  const user = c.get("user");
  if (!user) {
    throw new VnextError("UNAUTHORIZED", "Login required.");
  }
  const [order] = await createDb(c.env)
    .select()
    .from(orders)
    .where(and(eq(orders.id, c.req.param("orderId")), eq(orders.userId, user.id)))
    .limit(1);
  if (!order) {
    throw new VnextError("PAYMENT_ORDER_NOT_FOUND", "Order not found.");
  }
  return jsonOk(c, orderResponse(order));
});

billingRoutes.get("/zpay/notify", async (c) => {
  const zpay = await getStoredZpayConfig(c.env);
  const payload = c.req.query();
  const db = createDb(c.env);
  const outTradeNo = payload.out_trade_no ?? "";
  const providerTradeNo = payload.trade_no ?? "";
  const [order] = await db.select().from(orders).where(eq(orders.outTradeNo, outTradeNo)).limit(1);
  if (!order || order.provider !== "zpay") {
    return c.text("order not found", 404);
  }

  if (providerTradeNo) {
    const [existingEvent] = await db
      .select({ id: paymentEvents.id })
      .from(paymentEvents)
      .where(
        and(
          eq(paymentEvents.orderId, order.id),
          eq(paymentEvents.providerTradeNo, providerTradeNo),
          eq(paymentEvents.status, "TRADE_SUCCESS"),
        ),
      )
      .limit(1);
    if (existingEvent) {
      return c.text("success");
    }
  }

  const signatureValid = verifyZpaySign(payload, zpay.key);
  await db.insert(paymentEvents).values({
    id: createId("pev"),
    orderId: order.id,
    provider: "zpay",
    eventType: "notify",
    providerTradeNo,
    outTradeNo,
    status: payload.trade_status ?? "unknown",
    signatureValid,
    payloadJson: payload,
    createdAt: new Date(),
  });

  if (!signatureValid) {
    return c.text("invalid sign", 400);
  }
  if (payload.trade_status !== "TRADE_SUCCESS") {
    return c.text("success");
  }
  if (moneyToCents(payload.money ?? "") !== (order.payAmountCents || order.amountCents)) {
    return c.text("invalid amount", 400);
  }
  if (order.status === "paid") {
    return c.text("success");
  }

  await markOrderPaid(c.env, order.id, providerTradeNo, order.paymentType as PaymentMethod);
  return c.text("success");
});

billingRoutes.post("/creem/webhook", async (c) => {
  const creem = await getStoredCreemConfig(c.env);
  const rawBody = await c.req.text();
  const signatureValid = await verifyCreemWebhookSignature(
    rawBody,
    c.req.raw.headers,
    creem.webhookSecret,
  );
  let payload: CreemWebhookPayload;
  try {
    payload = JSON.parse(rawBody) as CreemWebhookPayload;
  } catch {
    return c.text("invalid json", 400);
  }
  const event = extractCreemWebhookData(payload);
  const db = createDb(c.env);

  // If it's a renewal webhook that only has subscriptionId and no orderId
  if (!event.orderId && event.subscriptionId && (event.eventType === "subscription.paid" || event.eventType === "invoice.payment_succeeded" || event.eventType === "payment.succeeded")) {
    const [user] = await db.select().from(users).where(eq(users.creemSubscriptionId, event.subscriptionId)).limit(1);
    if (user) {
      // We assume it's a renewal. For simplicity, we add 31 days. A more robust implementation would parse the exact interval from the webhook payload.
      const baseTime = user.planExpiresAt && user.planExpiresAt.getTime() > Date.now() ? user.planExpiresAt.getTime() : Date.now();
      const planExpiresAt = new Date(baseTime + 31 * 24 * 60 * 60 * 1000);
      await db.update(users).set({ planExpiresAt }).where(eq(users.id, user.id));
      return c.text("ok");
    }
  }

  if (!event.orderId) {
    return c.text("order not found", 404);
  }
  
  const [order] = await db.select().from(orders).where(eq(orders.id, event.orderId)).limit(1);
  if (!order || order.provider !== "creem") {
    return c.text("order not found", 404);
  }

  await db.insert(paymentEvents).values({
    id: createId("pev"),
    orderId: order.id,
    provider: "creem",
    eventType: event.eventType,
    providerTradeNo: event.providerTradeNo || event.eventId || null,
    outTradeNo: order.outTradeNo,
    status: event.status,
    signatureValid,
    payloadJson: payload,
    createdAt: new Date(),
  });

  if (!signatureValid) {
    return c.text("invalid sign", 400);
  }
  if (event.eventType !== "checkout.completed" && event.eventType !== "subscription.paid") {
    return c.text("ok");
  }
  if (
    event.amountCents !== null &&
    event.amountCents !== (order.payAmountCents || order.amountCents)
  ) {
    return c.text("invalid amount", 400);
  }
  if (event.currency && event.currency !== order.payCurrency) {
    return c.text("invalid currency", 400);
  }
  if (order.status === "paid") {
    return c.text("ok");
  }
  await markOrderPaid(
    c.env,
    order.id,
    event.providerTradeNo || event.providerOrderId || null,
    "checkout",
    event.subscriptionId
  );
  return c.text("ok");
});

async function createCreemOrder(
  c: Context<{ Bindings: Env; Variables: Variables }>,
  channel: PaymentChannel,
  input: {
    orderId: string;
    outTradeNo: string;
    userEmail: string;
    expiresAt: Date;
    context: CheckoutContext;
    quote: ReturnType<typeof toPaymentOption>;
    method: PaymentMethod;
  },
) {
  const config = channel.config;
  const productId =
    input.context.billingPeriod === "yearly" ? config.product_id_yearly : config.product_id_monthly;
  if (!productId) {
    throw new VnextError("PAYMENT_CONFIG_MISSING", "Creem product ID is missing.");
  }
  const result = await createCreemCheckout(
    {
      environment: config.environment,
      apiKey: config.api_key || "",
    },
    {
      productId,
      requestId: input.orderId,
      successUrl: webUrl(c.env, config.success_path || "/account/billing?payment=success"),
      customerEmail: input.userEmail,
      metadata: {
        order_id: input.orderId,
        out_trade_no: input.outTradeNo,
        user_id: c.get("user")?.id ?? "",
        plan: input.context.plan.code,
        billing_period: input.context.billingPeriod,
      },
    },
  );
  await createDb(c.env)
    .update(orders)
    .set({
      providerOrderId: result.id ?? result.order?.id ?? null,
      providerTradeNo: result.order?.transaction ?? null,
      payUrl: result.checkout_url ?? null,
      rawResponseJson: result,
      updatedAt: new Date(),
    })
    .where(eq(orders.id, input.orderId));
  return {
    ...checkoutResponse(input, channel),
    checkout_url: result.checkout_url ?? null,
    pay_url: result.checkout_url ?? null,
  };
}

async function createZpayOrder(
  c: Context<{ Bindings: Env; Variables: Variables }>,
  channel: PaymentChannel,
  input: {
    orderId: string;
    outTradeNo: string;
    expiresAt: Date;
    context: CheckoutContext;
    quote: ReturnType<typeof toPaymentOption>;
    method: PaymentMethod;
  },
) {
  const zpay = assertZpayConfig(channel);
  const notifyUrl = `${apiPublicBaseUrl(c.env)}/api/billing/zpay/notify`;
  const params: Record<string, string> = {
    pid: zpay.pid,
    type: "alipay",
    out_trade_no: input.outTradeNo,
    notify_url: notifyUrl,
    name: `${input.context.plan.name} Plan ${
      input.context.billingPeriod === "yearly" ? "Annual" : "Monthly"
    }`,
    money: centsToMoney(input.quote.pay_amount_cents),
    clientip: clientIp(c),
    device: "pc",
    param: input.orderId,
  };
  params.sign = signZpayParams(params, zpay.key);
  params.sign_type = "MD5";
  const result = await requestZpay(zpay.apiUrl, params);
  await createDb(c.env)
    .update(orders)
    .set({
      providerOrderId: result.O_id ?? null,
      providerTradeNo: result.trade_no ?? null,
      payUrl: result.payurl ?? null,
      payUrl2: result.payurl2 ?? null,
      qrCode: result.qrcode ?? result.payurl ?? null,
      qrImage: result.img ?? null,
      rawResponseJson: result,
      updatedAt: new Date(),
    })
    .where(eq(orders.id, input.orderId));
  return {
    ...checkoutResponse(input, channel),
    pay_url: result.payurl ?? null,
    qr_code: result.qrcode ?? result.payurl ?? null,
    qr_image: result.img ?? null,
  };
}

async function buildCheckoutContext(
  env: Env,
  billingPeriod: "monthly" | "yearly",
  channel: PaymentChannel,
): Promise<CheckoutContext> {
  const plan = (await listPlanRows(env)).find((item) => item.code === "pro");
  if (!plan || plan.priceCents <= 0) {
    throw new VnextError("PAYMENT_ORDER_INVALID", "Plan cannot be purchased.");
  }
  const baseAmountCents =
    billingPeriod === "yearly" && plan.yearlyPriceCents > 0
      ? plan.yearlyPriceCents
      : plan.priceCents;
  return {
    plan,
    billingPeriod,
    baseAmountCents,
    durationDays: parseDurationDays(billingPeriod),
  };
}

function toPaymentOption(channel: PaymentChannel, baseAmountCents: number) {
  const rate =
    channel.provider === "zpay" && typeof channel.config.usd_cny_rate === "number"
      ? channel.config.usd_cny_rate
      : 1;
  const payAmountCents =
    channel.provider === "zpay" ? convertUsdToCnyCents(baseAmountCents, rate) : baseAmountCents;
  return {
    provider: channel.provider,
    name: channel.name,
    payment_method: paymentMethodForProvider(channel.provider),
    base_amount_cents: baseAmountCents,
    base_currency: "USD",
    pay_amount_cents: payAmountCents,
    pay_currency: channel.payCurrency,
    exchange_rate: String(rate),
    is_default: channel.isDefault,
  };
}

function checkoutResponse(
  input: {
    orderId: string;
    outTradeNo: string;
    expiresAt: Date;
    context: CheckoutContext;
    quote: ReturnType<typeof toPaymentOption>;
    method: PaymentMethod;
  },
  channel: PaymentChannel,
) {
  return {
    order_id: input.orderId,
    out_trade_no: input.outTradeNo,
    status: "pending",
    amount_cents: input.quote.pay_amount_cents,
    currency: input.quote.pay_currency,
    base_amount_cents: input.quote.base_amount_cents,
    base_currency: input.quote.base_currency,
    pay_amount_cents: input.quote.pay_amount_cents,
    pay_currency: input.quote.pay_currency,
    exchange_rate: input.quote.exchange_rate,
    provider: channel.provider,
    billing_period: input.context.billingPeriod,
    payment_type: input.method,
    payment_method: input.method,
    pay_url: null,
    checkout_url: null,
    qr_code: null,
    qr_image: null,
    expires_at: input.expiresAt,
  };
}

function orderResponse(order: typeof orders.$inferSelect) {
  return {
    order_id: order.id,
    out_trade_no: order.outTradeNo,
    status: order.status,
    amount_cents: order.payAmountCents || order.amountCents,
    currency: order.payCurrency || order.currency,
    base_amount_cents: order.baseAmountCents || order.amountCents,
    base_currency: order.baseCurrency || order.currency,
    pay_amount_cents: order.payAmountCents || order.amountCents,
    pay_currency: order.payCurrency || order.currency,
    exchange_rate: order.exchangeRate || "1",
    provider: order.provider,
    billing_period: order.billingPeriod,
    payment_type: order.paymentType,
    payment_method: order.paymentType,
    pay_url: order.payUrl,
    checkout_url: order.payUrl,
    qr_code: order.qrCode,
    qr_image: order.qrImage,
    paid_at: order.paidAt,
    expires_at: order.expiresAt,
  };
}

async function requestZpay(apiUrl: string, params: Record<string, string>): Promise<ZpayResponse> {
  const form = new FormData();
  for (const [key, value] of Object.entries(params)) {
    form.set(key, value);
  }
  const response = await fetch(apiUrl, { method: "POST", body: form });
  const result = (await response.json().catch(() => null)) as ZpayResponse | null;
  if (!response.ok || !result || Number(result.code) !== 1) {
    throw new VnextError("PAYMENT_PROVIDER_FAILED", result?.msg || "Payment provider failed.");
  }
  if (!result.qrcode && !result.payurl && !result.img) {
    throw new VnextError("PAYMENT_PROVIDER_FAILED", "Payment provider did not return a QR code.");
  }
  return result;
}

async function markOrderPaid(
  env: Env,
  orderId: string,
  providerTradeNo: string | null,
  paymentType: PaymentMethod,
  subscriptionId?: string,
) {
  const db = createDb(env);
  const now = new Date();
  const updatedOrders = await db
    .update(orders)
    .set({
      status: "paid",
      providerTradeNo,
      paidAt: now,
      updatedAt: now,
    })
    .where(and(eq(orders.id, orderId), eq(orders.status, "pending")))
    .returning();

  if (updatedOrders.length === 0) return;
  const order = updatedOrders[0];
  const [userRow] = await db
    .select({ plan: users.plan, planExpiresAt: users.planExpiresAt, creemSubscriptionId: users.creemSubscriptionId })
    .from(users)
    .where(eq(users.id, order.userId))
    .limit(1);
  if (!userRow) {
    throw new VnextError("PAYMENT_ORDER_INVALID", "Order user not found.");
  }
  const baseTime =
    userRow.planExpiresAt && userRow.planExpiresAt > now
      ? userRow.planExpiresAt.getTime()
      : now.getTime();
  const planExpiresAt = new Date(baseTime + order.durationDays * 24 * 60 * 60 * 1000);

  await db
    .update(users)
    .set({
      plan: order.plan,
      planId: order.planId,
      planExpiresAt,
      creemSubscriptionId: subscriptionId || userRow.creemSubscriptionId,
      updatedAt: now,
    })
    .where(eq(users.id, order.userId));
  await db
    .insert(planEntitlementEvents)
    .values({
      id: createId("pee"),
      userId: order.userId,
      eventType: userRow.plan === "pro" ? "payment_renew" : "payment_upgrade",
      sourceType: "order",
      sourceId: order.id,
      fromPlan: userRow.plan,
      toPlan: order.plan,
      fromPlanExpiresAt: userRow.planExpiresAt,
      toPlanExpiresAt: planExpiresAt,
      payloadJson: {
        out_trade_no: order.outTradeNo,
        provider_trade_no: providerTradeNo,
        provider: order.provider,
        payment_type: paymentType,
        base_amount_cents: order.baseAmountCents,
        base_currency: order.baseCurrency,
        pay_amount_cents: order.payAmountCents,
        pay_currency: order.payCurrency,
      },
      createdAt: now,
    })
    .catch(() => {});
  await applyPlanChangeSideEffects(env, order.userId, order.plan);
}

function resolvePaymentMethod(
  channel: PaymentChannel,
  requested: string | undefined,
): PaymentMethod {
  const expected = paymentMethodForProvider(channel.provider);
  if (!requested) return expected;
  if (requested !== expected) {
    throw new VnextError("PAYMENT_ORDER_INVALID", "Unsupported payment method.");
  }
  return expected;
}

async function getStoredZpayConfig(env: Env) {
  const channel = (await listPaymentChannels(env)).find((item) => item.provider === "zpay");
  if (!channel) {
    throw new VnextError("PAYMENT_CONFIG_MISSING", "Payment provider is not configured.");
  }
  return assertZpayConfig(channel);
}

async function getStoredCreemConfig(env: Env) {
  const channel = (await listPaymentChannels(env)).find((item) => item.provider === "creem");
  if (!channel?.config.webhook_secret) {
    throw new VnextError("PAYMENT_CONFIG_MISSING", "Payment provider is not configured.");
  }
  return { webhookSecret: channel.config.webhook_secret };
}

function assertZpayConfig(channel: PaymentChannel) {
  const config = channel.config;
  if (!config.pid || !config.key) {
    throw new VnextError("PAYMENT_CONFIG_MISSING", "Payment provider is not configured.");
  }
  return {
    apiUrl: config.api_url || "https://zpayz.cn/mapi.php",
    pid: config.pid,
    key: config.key,
  };
}

function parseDurationDays(billingPeriod: string) {
  return billingPeriod === "yearly" ? 365 : 31;
}

function clientIp(c: Context<{ Bindings: Env; Variables: Variables }>) {
  return (
    c.req.header("cf-connecting-ip") ||
    c.req.header("x-forwarded-for")?.split(",")[0]?.trim() ||
    "127.0.0.1"
  );
}

function apiPublicBaseUrl(env: Env) {
  if (!env.API_PUBLIC_BASE_URL) {
    throw new VnextError("PAYMENT_CONFIG_MISSING", "API public base URL is not configured.");
  }
  return env.API_PUBLIC_BASE_URL.replace(/\/+$/, "");
}

function webUrl(env: Env, path: string) {
  const base = env.WEB_ORIGIN || "http://localhost:5173";
  return `${base.replace(/\/+$/, "")}${path.startsWith("/") ? path : `/${path}`}`;
}
