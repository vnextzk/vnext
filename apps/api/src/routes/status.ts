import { Hono } from "hono";
import { jsonOk } from "../lib/http.js";
import type { Env, Variables } from "../types.js";

export const statusRoutes = new Hono<{ Bindings: Env; Variables: Variables }>();

const DISCORD_INVITE_SETTING_KEY = "web.discord_invite";
const QQ_GROUP_SETTING_KEY = "web.qq_group";

statusRoutes.get("/status", async (c) => {
  const maintenance = (await c.env.CONFIG.get("maintenance_mode")) === "true";
  const retryAfter = Number((await c.env.CONFIG.get("maintenance_retry_after_seconds")) ?? "300");
  return jsonOk(c, {
    status: maintenance ? "maintenance" : "operational",
    maintenance_mode: maintenance,
    free_queue_backlog: null,
    pro_queue_backlog: null,
    estimated_wait_seconds: null,
    retry_after_seconds: maintenance && Number.isFinite(retryAfter) ? retryAfter : null,
  });
});

statusRoutes.get("/community-entry", async (c) => {
  const settings = await c.env.CONFIG.get<{ url: string | null }>(
    DISCORD_INVITE_SETTING_KEY,
    "json",
  );
  const qqSettings = await c.env.CONFIG.get<{ url: string | null }>(QQ_GROUP_SETTING_KEY, "json");
  return jsonOk(c, {
    discord_invite_url: settings?.url ?? null,
    qq_group_url: qqSettings?.url ?? null,
  });
});
