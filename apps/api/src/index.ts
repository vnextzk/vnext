import { VnextError } from "@vnext/shared";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { ProjectLockDO } from "./do/project-lock.js";
import { RateLimitDO } from "./do/rate-limit.js";
import { jsonError, jsonOk, requestContext } from "./lib/http.js";
import { accountRoutes } from "./routes/account.js";
import { adminRoutes } from "./routes/admin.js";
import { announcementRoutes } from "./routes/announcements.js";
import { authRoutes } from "./routes/auth.js";
import { billingRoutes } from "./routes/billing.js";
import { cliRoutes } from "./routes/cli.js";
import { deploymentRoutes } from "./routes/deployments.js";
import { messageRoutes } from "./routes/messages.js";
import { planRoutes } from "./routes/plans.js";
import { projectRoutes } from "./routes/projects.js";
import { statsRoutes } from "./routes/stats.js";
import { statusRoutes } from "./routes/status.js";
import type { Env, Variables } from "./types.js";

const app = new Hono<{ Bindings: Env; Variables: Variables }>();

app.use("*", requestContext);
app.use("*", async (c, next) => {
  const allowedOrigins = [
    c.env.WEB_ORIGIN || "http://localhost:5173",
    c.env.ADMIN_ORIGIN || "http://localhost:5174",
  ];
  const origin = c.req.header("origin") ?? "";

  return cors({
    origin: allowedOrigins.includes(origin) ? origin : allowedOrigins[0],
    credentials: true,
  })(c, next);
});

app.onError((error, c) => jsonError(c, error));

app.get("/api/health", (c) =>
  jsonOk(c, {
    status: "ok",
    service: "vnext-api",
    runtime: "cloudflare-workers",
  }),
);

app.route("/api/auth", authRoutes);
app.route("/api/account", accountRoutes);
app.route("/api/announcements", announcementRoutes);
app.route("/api/billing", billingRoutes);
app.route("/api/cli", cliRoutes);
app.route("/api/messages", messageRoutes);
app.route("/api/admin", adminRoutes);
app.route("/api", statusRoutes);
app.route("/api", planRoutes);
app.route("/api", statsRoutes);
app.route("/api", deploymentRoutes);
app.route("/api/projects", projectRoutes);

app.notFound((c) => jsonError(c, new VnextError("NOT_FOUND", "Route not found.")));

export { ProjectLockDO, RateLimitDO };

export default app;
