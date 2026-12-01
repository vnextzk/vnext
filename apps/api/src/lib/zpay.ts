import { VnextError } from "@vnext/shared";
import { md5 } from "./md5.js";

export type ZpayPaymentType = "alipay";

type Signable = Record<string, string | number | null | undefined>;

export function signZpayParams(params: Signable, key: string) {
  const base = Object.entries(params)
    .filter(
      ([name, value]) =>
        name !== "sign" &&
        name !== "sign_type" &&
        value !== undefined &&
        value !== null &&
        value !== "",
    )
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([name, value]) => `${name}=${String(value)}`)
    .join("&");
  return md5(`${base}${key}`);
}

export function verifyZpaySign(params: Signable, key: string) {
  const expected = signZpayParams(params, key);
  return String(params.sign ?? "").toLowerCase() === expected;
}

export function centsToMoney(amountCents: number) {
  return (amountCents / 100).toFixed(2);
}

export function moneyToCents(money: string) {
  const normalized = money.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) {
    throw new VnextError("PAYMENT_ORDER_INVALID", "Invalid payment amount.");
  }
  const [yuan, cents = ""] = normalized.split(".");
  return Number(yuan) * 100 + Number(cents.padEnd(2, "0"));
}

export function createOutTradeNo() {
  const suffix = Array.from(crypto.getRandomValues(new Uint8Array(4)), (value) =>
    (value % 36).toString(36),
  ).join("");
  return `VN${Date.now().toString(36).toUpperCase()}${suffix.toUpperCase()}`;
}
