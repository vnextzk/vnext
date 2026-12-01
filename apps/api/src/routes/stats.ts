import { dailyProjectStats } from "@vnext/shared/db/schema";
import { eq, sum } from "drizzle-orm";
import { Hono } from "hono";
import { requireUser } from "../lib/auth.js";
import { createDb } from "../lib/db.js";
import { clientIp, jsonOk } from "../lib/http.js";
import type { Env, Variables } from "../types.js";
import { requireOwnerProject } from "./projects.js";

export const statsRoutes = new Hono<{ Bindings: Env; Variables: Variables }>();

statsRoutes.use("/projects/:project_id/stats", requireUser);
statsRoutes.use("/projects/:project_id/logs", requireUser);

statsRoutes.get("/projects/:project_id/stats", async (c) => {
  const project = await requireOwnerProject(c.env, c.get("user")?.id, c.req.param("project_id"));
  const today = new Date().toISOString().slice(0, 10);
  const db = createDb(c.env);
  const [{ totalHtmlPv }] = await db
    .select({ totalHtmlPv: sum(dailyProjectStats.htmlPv) })
    .from(dailyProjectStats)
    .where(eq(dailyProjectStats.projectId, project.id));
  const [todayStats] = await db
    .select({ htmlPv: dailyProjectStats.htmlPv })
    .from(dailyProjectStats)
    .where(eq(dailyProjectStats.id, `stats_${project.id}_${today}`))
    .limit(1);
  return jsonOk(c, {
    today_html_pv: todayStats?.htmlPv ?? 0,
    total_html_pv: Number(totalHtmlPv ?? 0),
    sampled_log_limit_reached: false,
  });
});

statsRoutes.get("/projects/:project_id/logs", async (c) => {
  await requireOwnerProject(c.env, c.get("user")?.id, c.req.param("project_id"));
  return jsonOk(c, {
    items: [],
    page: 1,
    page_size: 50,
    total: 0,
    message: "V1 stores aggregate PV only; detailed access logs are disabled.",
  });
});

statsRoutes.post("/site/traffic", async (c) => {
  const host = new URL(c.req.url).hostname.toLowerCase();
  const domain = host === "www.vnext.cc" ? "vnext.cc" : host;

  if (domain !== "vnext.cc") {
    return jsonOk(c, { tracked: false });
  }

  c.executionCtx.waitUntil(
    c.env.MAINTENANCE_QUEUE.send({
      type: "traffic_stats",
      domain,
      ip: clientIp(c),
      timestamp: new Date().toISOString(),
    }).catch((error) => console.warn("Failed to enqueue site traffic", domain, error)),
  );

  return jsonOk(c, { tracked: true });
});
