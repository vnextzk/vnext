import { projects } from "@vnext/shared/db/schema";
import { eq } from "drizzle-orm";
import type { Env } from "../types.js";
import { createDb } from "./db.js";
import { routeMaintenanceQueue } from "./queues.js";

export async function enqueueUserRouteSync(env: Env, userId: string) {
  const rows = await createDb(env)
    .select({
      id: projects.id,
      status: projects.status,
      currentDeploymentId: projects.currentDeploymentId,
    })
    .from(projects)
    .where(eq(projects.userId, userId));

  await Promise.all(
    rows
      .filter(
        (project) =>
          project.currentDeploymentId &&
          project.status !== "deleted" &&
          project.status !== "banned",
      )
      .map((project) =>
        routeMaintenanceQueue(env).send({
          type: "route_sync",
          project_id: project.id,
          deployment_id: project.currentDeploymentId as string,
        }),
      ),
  );
}

export async function applyPlanChangeSideEffects(env: Env, userId: string, plan: string) {
  if (plan === "free") {
    // 1. 清除 D1 中所有项目的密码设置
    await env.DB.prepare(
      "UPDATE projects SET password_enabled = 0, access_password = NULL, updated_at = ? WHERE user_id = ? AND password_enabled = 1",
    )
      .bind(Date.now(), userId)
      .run();

    // 2. 清除所有项目 KV 路由中的密码字段（包括离线项目）
    const projectRows = await env.DB.prepare(
      "SELECT random_subdomain, custom_subdomain FROM projects WHERE user_id = ? AND deleted_at IS NULL",
    )
      .bind(userId)
      .all<{ random_subdomain: string; custom_subdomain: string | null }>();
    for (const row of projectRows.results ?? []) {
      const keys = [row.random_subdomain, row.custom_subdomain].filter(Boolean) as string[];
      await Promise.all(
        keys.map(async (key) => {
          const route = (await env.ROUTES.get(key, "json")) as Record<string, unknown> | null;
          if (route && (route.password_enabled || route.password)) {
            route.password_enabled = undefined;
            route.password = undefined;
            await env.ROUTES.put(key, JSON.stringify(route));
          }
        }),
      );
    }

    // 3. 回收自定义域名并同步路由
    const { reclaimFreePlanDomainEntitlementsWithRouteSync } = await import(
      "../routes/projects.js"
    );
    await reclaimFreePlanDomainEntitlementsWithRouteSync(env, userId);
  } else {
    // 升级到 Pro 时，恢复被降级的自定义域名
    const { restoreProPlanDomainEntitlements } = await import("../routes/projects.js");
    await restoreProPlanDomainEntitlements(env, userId);
    await enqueueUserRouteSync(env, userId);
  }
}
