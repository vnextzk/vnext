import { VnextError } from "@vnext/shared";
import { hmacSha256Hex, timingSafeEqual } from "./crypto.js";

export type CreemConfig = {
  environment?: "test" | "production";
  apiKey: string;
  webhookSecret?: string;
};

export type CreemCheckoutResponse = {
  id?: string;
  checkout_url?: string;
  request_id?: string;
  order?: {
    id?: string;
    amount?: number;
    currency?: string;
    status?: string;
    transaction?: string;
  };
  status?: string;
  [key: string]: unknown;
};

export type CreemWebhookPayload = {
  id?: string;
  eventType?: string;
  object?: {
    id?: string;
    request_id?: string;
    status?: string;
    metadata?: Record<string, unknown>;
    order?: {
      id?: string;
      amount?: number;
      amount_paid?: number;
      currency?: string;
      transaction?: string;
      status?: string;
    };
    [key: string]: unknown;
  };
  [key: string]: unknown;
};

export function creemApiBaseUrl(environment: "test" | "production" | undefined) {
  return environment === "production" ? "https://api.creem.io" : "https://test-api.creem.io";
}

export async function createCreemCheckout(
  config: CreemConfig,
  input: {
    productId: string;
    requestId: string;
    successUrl: string;
    customerEmail: string;
    metadata: Record<string, string>;
  },
): Promise<CreemCheckoutResponse> {
  if (!config.apiKey || !input.productId) {
    throw new VnextError("PAYMENT_CONFIG_MISSING", "Payment provider is not configured.");
  }
  const response = await fetch(`${creemApiBaseUrl(config.environment)}/v1/checkouts`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": config.apiKey,
    },
    body: JSON.stringify({
      product_id: input.productId,
      request_id: input.requestId,
      customer: { email: input.customerEmail },
      success_url: input.successUrl,
      metadata: input.metadata,
    }),
  });
  const responseText = await response.text();
  let result: CreemCheckoutResponse | null = null;
  try {
    result = JSON.parse(responseText);
  } catch (e) {
    console.error("Failed to parse Creem response:", responseText);
  }

  if (!response.ok || !result) {
    console.error("Creem checkout failed. Status:", response.status, "Body:", responseText);
    throw new VnextError("PAYMENT_PROVIDER_FAILED", "Payment provider failed.", {
      status: response.status,
      body: responseText,
    });
  }
  if (!result.checkout_url) {
    throw new VnextError(
      "PAYMENT_PROVIDER_FAILED",
      "Payment provider did not return checkout URL.",
    );
  }
  return result;
}

export async function verifyCreemWebhookSignature(
  rawBody: string,
  headers: Headers,
  secret: string | undefined,
) {
  if (!secret) return false;
  const signature =
    headers.get("creem-signature") ||
    headers.get("x-creem-signature") ||
    headers.get("svix-signature");
  if (!signature) return false;
  const expected = await hmacSha256Hex(secret, rawBody);
  return signature
    .split(" ")
    .flatMap((part) => part.split(","))
    .map((part) => part.trim().replace(/^v\d+=/, ""))
    .some((candidate) => timingSafeEqual(candidate.toLowerCase(), expected));
}

export function extractCreemWebhookData(payload: CreemWebhookPayload) {
  const object = payload.object ?? {};
  const metadata = (object.metadata ?? {}) as Record<string, unknown>;
  const order = object.order ?? {};
  const orderId = stringValue(metadata.order_id) || stringValue(object.request_id);
  return {
    eventId: stringValue(payload.id),
    eventType: stringValue(payload.eventType) || "unknown",
    orderId,
    subscriptionId: stringValue(object.subscription_id) || stringValue(object.subscription),
    status: stringValue(object.status) || stringValue(order.status) || "unknown",
    providerOrderId: stringValue(object.id) || stringValue(order.id),
    providerTradeNo: stringValue(order.transaction),
    amountCents: numberValue(object.custom_price) || numberValue(order.amount) || numberValue(object.amount),
    currency: stringValue(order.currency) || stringValue(object.currency),
  };
}

function stringValue(value: unknown) {
  return typeof value === "string" ? value : "";
}

function numberValue(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}
