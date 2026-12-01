import { VnextError } from "@vnext/shared";
import type { AppContext } from "./http.js";

export async function assertRateLimit(
  c: AppContext,
  key: string,
  limit: number,
  windowSeconds: number,
  code:
    | "RATE_LIMITED"
    | "DEPLOY_RATE_LIMITED"
    | "EMAIL_RATE_LIMITED_ADDRESS"
    | "EMAIL_RATE_LIMITED_IP" = "RATE_LIMITED",
) {
  const id = c.env.RATE_LIMIT_DO.idFromName(key);
  const stub = c.env.RATE_LIMIT_DO.get(id);
  const response = await stub.fetch("https://rate-limit/check", {
    method: "POST",
    body: JSON.stringify({ key, limit, windowSeconds }),
  });
  if (response.status === 429) {
    throw new VnextError(code, "Too many requests.", { retry_after_seconds: windowSeconds });
  }
  if (!response.ok) {
    throw new VnextError("INTERNAL_ERROR", "Rate limit service failed.");
  }
}
