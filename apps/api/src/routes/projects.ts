import {
  VnextError,
  createId,
  createProjectSchema,
  createRandomSubdomain,
  updateCustomSubdomainSchema,
  updatePasswordSchema,
  updateProjectSchema,
} from "@vnext/shared";
import {
  customDomains,
  dailyProjectStats,
  deployments,
  projects,
  subdomainBindings,
  users,
} from "@vnext/shared/db/schema";
import { reclaimFreePlanDomainEntitlements as reclaimFreePlanDomainEntitlementsShared } from "@vnext/shared/db/schema";
import { and, count, desc, eq, inArray, isNull, lt, ne, not, or, sum } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { requireUser } from "../lib/auth.js";
import { createDb } from "../lib/db.js";
import { isUniqueConstraintError } from "../lib/errors.js";
import { jsonOk } from "../lib/http.js";
import { assetMaintenanceQueue, routeMaintenanceQueue } from "../lib/queues.js";
import { assertRateLimit } from "../lib/rate-limit.js";
import { jsonValidator } from "../lib/validation.js";
import type { Env, Variables } from "../types.js";
export const projectRoutes = new Hono<{ Bindings: Env; Variables: Variables }>();

const RESERVED_SUBDOMAINS = new Set(["admin", "api", "app", "assets", "status", "www"]);
const RESERVED_CUSTOM_DOMAIN_SUFFIXES = ["workers.dev"];

projectRoutes.use("*", requireUser);

projectRoutes.post("/", jsonValidator(createProjectSchema), async (c) => {
  const user = c.get("user");
  if (!user) {
    throw new VnextError("UNAUTHORIZED", "Login required.");
  }
  const input = c.req.valid("json");
  await assertRateLimit(c, `project-create:${user.id}`, user.entitlements.projectLimit * 4, 3600);
  const db = createDb(c.env);
  const [{ projectCount }] = await db
    .select({ projectCount: count() })
    .from(projects)
    .where(and(eq(projects.userId, user.id), ne(projects.status, "deleted")));
  if (projectCount >= user.entitlements.projectLimit) {
    throw new VnextError("PROJECT_QUOTA_EXCEEDED", "Project quota exceeded.");
  }
  const now = new Date();
  const id = createId("p");
  const randomSubdomain = await allocateRandomSubdomain(c.env);
  try {
    await db.insert(projects).values({
      id,
      userId: user.id,
      name: input.name,
      randomSubdomain,
      status: "pending",
      routeStatus: "pending",
      createdAt: now,
      updatedAt: now,
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new VnextError("PROJECT_NAME_TAKEN", "Project name is already taken.");
    }
    throw error;
  }
  try {
    await db.insert(subdomainBindings).values({
      id: createId("bind"),
      projectId: id,
      userId: user.id,
      subdomain: randomSubdomain,
      type: "random",
      status: "active",
      createdAt: now,
      updatedAt: now,
    });
  } catch (error) {
    await db.delete(projects).where(eq(projects.id, id));
    if (isUniqueConstraintError(error)) {
      throw new VnextError("INTERNAL_ERROR", "Failed to allocate subdomain.");
    }
    throw error;
  }
  return jsonOk(c, {
    project_id: id,
    name: input.name,
    random_subdomain: randomSubdomain,
    url: urlFor(c.env, randomSubdomain),
    status: "pending",
  });
});

projectRoutes.get("/", async (c) => {
  const user = c.get("user");
  if (!user) {
    throw new VnextError("UNAUTHORIZED", "Login required.");
  }
  const db = createDb(c.env);
  const rows = await db
    .select()
    .from(projects)
    .where(and(eq(projects.userId, user.id), isNull(projects.deletedAt)))
    .orderBy(desc(projects.createdAt));
  const today = new Date().toISOString().slice(0, 10);
  const statsRows =
    rows.length === 0
      ? []
      : await db
          .select({ projectId: dailyProjectStats.projectId, htmlPv: dailyProjectStats.htmlPv })
          .from(dailyProjectStats)
          .where(
            and(
              inArray(
                dailyProjectStats.projectId,
                rows.map((project) => project.id),
              ),
              eq(dailyProjectStats.date, today),
            ),
          );
  const activeDomainRows =
    rows.length === 0
      ? []
      : await db
          .select({ projectId: customDomains.projectId, domain: customDomains.domain })
          .from(customDomains)
          .where(
            and(
              inArray(
                customDomains.projectId,
                rows.map((project) => project.id),
              ),
              ne(customDomains.status, "expired_downgrade"),
            ),
          );
  const todayPvByProject = new Map(statsRows.map((row) => [row.projectId, row.htmlPv]));
  const activeDomainByProject = new Map(activeDomainRows.map((row) => [row.projectId, row.domain]));
  return jsonOk(c, {
    items: rows.map((project) => {
      const activeDomain = activeDomainByProject.get(project.id);
      return {
        id: project.id,
        name: project.name,
        url: activeDomain
          ? `https://${activeDomain}`
          : urlFor(c.env, project.customSubdomain ?? project.randomSubdomain),
        status: project.status,
        is_online: project.isOnline,
        today_html_pv: todayPvByProject.get(project.id) ?? 0,
        last_deployed_at: project.currentDeploymentId ? project.updatedAt : null,
      };
    }),
  });
});

projectRoutes.get("/:project_id", async (c) => {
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
  const primaryUrl = await projectPrimaryUrl(
    c.env,
    project.id,
    project.customSubdomain,
    project.randomSubdomain,
  );
  return jsonOk(c, {
    id: project.id,
    name: project.name,
    url: primaryUrl,
    custom_subdomain: project.customSubdomain,
    platform_url: project.customSubdomain ? urlFor(c.env, project.customSubdomain) : null,
    random_url: urlFor(c.env, project.randomSubdomain),
    status: project.status,
    route_status: project.routeStatus,
    is_online: project.isOnline,
    password_enabled: project.passwordEnabled,
    password: project.accessPassword,
    current_deployment_id: project.currentDeploymentId,
    previous_deployment_id: project.previousDeploymentId,
    today_html_pv: todayStats?.htmlPv ?? 0,
    total_html_pv: Number(totalHtmlPv ?? 0),
  });
});

/* ---------- Offline / Online ---------- */

projectRoutes.post("/:project_id/offline", async (c) => {
  const user = c.get("user");
  if (!user) throw new VnextError("UNAUTHORIZED", "Login required.");
  const project = await requireOwnerProject(c.env, user.id, c.req.param("project_id"));
  if (!project.currentDeploymentId) {
    throw new VnextError("BAD_REQUEST", "Project has no deployment.");
  }
  if (!project.isOnline) {
    return jsonOk(c, { is_online: false });
  }
  const now = new Date();
  const existing = (await c.env.ROUTES.get(project.randomSubdomain, "json")) as Record<
    string,
    unknown
  > | null;
  const offlineRoute = { ...(existing ?? {}), offline: true, updated_at: now.toISOString() };
  await putProjectRoutes(
    c.env,
    project.id,
    project.randomSubdomain,
    project.customSubdomain,
    offlineRoute,
  );
  await createDb(c.env)
    .update(projects)
    .set({ isOnline: false, offlineAt: now, updatedAt: now })
    .where(eq(projects.id, project.id));
  return jsonOk(c, { is_online: false });
});

projectRoutes.post("/:project_id/online", async (c) => {
  const user = c.get("user");
  if (!user) throw new VnextError("UNAUTHORIZED", "Login required.");
  const project = await requireOwnerProject(c.env, user.id, c.req.param("project_id"));
  if (!project.currentDeploymentId) {
    throw new VnextError("BAD_REQUEST", "Project has no deployment.");
  }
  if (project.isOnline) {
    return jsonOk(c, { is_online: true });
  }
  const [deployment] = await createDb(c.env)
    .select({ r2Prefix: deployments.r2Prefix })
    .from(deployments)
    .where(and(eq(deployments.id, project.currentDeploymentId), eq(deployments.status, "success")))
    .limit(1);
  if (!deployment?.r2Prefix) {
    throw new VnextError("INTERNAL_ERROR", "Active deployment has no assets.");
  }
  const route: Record<string, unknown> = {
    project_id: project.id,
    deployment_id: project.currentDeploymentId,
    r2_prefix: deployment.r2Prefix,
    plan: user.plan ?? "free",
    show_attribution_badge: user.entitlements?.showAttributionBadge ?? true,
    plan_expires_at: user.planExpiresAt?.toISOString() ?? null,
    updated_at: new Date().toISOString(),
  };
  if (project.passwordEnabled && project.accessPassword) {
    route.password_enabled = true;
    route.password = project.accessPassword;
  }
  await putProjectRoutes(
    c.env,
    project.id,
    project.randomSubdomain,
    project.customSubdomain,
    route,
  );
  const now = new Date();
  await createDb(c.env)
    .update(projects)
    .set({ isOnline: true, offlineAt: null, updatedAt: now })
    .where(eq(projects.id, project.id));
  return jsonOk(c, { is_online: true });
});

/* ---------- Password Access ---------- */

projectRoutes.put("/:project_id/password", jsonValidator(updatePasswordSchema), async (c) => {
  const user = c.get("user");
  if (!user) throw new VnextError("UNAUTHORIZED", "Login required.");
  const project = await requireOwnerProject(c.env, user.id, c.req.param("project_id"));
  const { password } = c.req.valid("json");
  const now = new Date();

  if (password === null) {
    // Disable password protection — no entitlement check needed
    await createDb(c.env)
      .update(projects)
      .set({ passwordEnabled: false, accessPassword: null, updatedAt: now })
      .where(eq(projects.id, project.id));
    if (project.currentDeploymentId) {
      const existing = (await c.env.ROUTES.get(project.randomSubdomain, "json")) as Record<
        string,
        unknown
      > | null;
      if (existing) {
        const { password: _, ...rest } = existing;
        await putProjectRoutes(
          c.env,
          project.id,
          project.randomSubdomain,
          project.customSubdomain,
          {
            ...rest,
            password_enabled: false,
            updated_at: now.toISOString(),
          },
        );
      }
    }
    return jsonOk(c, { password_enabled: false });
  }

  // Enable password protection
  if (!user.entitlements.allowPasswordAccess) {
    throw new VnextError("FORBIDDEN", "Password access is a Pro feature.");
  }
  await createDb(c.env)
    .update(projects)
    .set({ passwordEnabled: true, accessPassword: password, updatedAt: now })
    .where(eq(projects.id, project.id));
  if (project.currentDeploymentId) {
    const existing = (await c.env.ROUTES.get(project.randomSubdomain, "json")) as Record<
      string,
      unknown
    > | null;
    if (existing) {
      await putProjectRoutes(c.env, project.id, project.randomSubdomain, project.customSubdomain, {
        ...existing,
        password_enabled: true,
        password,
        updated_at: now.toISOString(),
      });
    }
  }
  return jsonOk(c, { password_enabled: true });
});

projectRoutes.patch("/:project_id", jsonValidator(updateProjectSchema), async (c) => {
  const project = await requireOwnerProject(c.env, c.get("user")?.id, c.req.param("project_id"));
  try {
    await createDb(c.env)
      .update(projects)
      .set({ name: c.req.valid("json").name, updatedAt: new Date() })
      .where(eq(projects.id, project.id));
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new VnextError("PROJECT_NAME_TAKEN", "Project name is already taken.");
    }
    throw error;
  }
  return jsonOk(c, {});
});

projectRoutes.put(
  "/:project_id/custom-subdomain",
  jsonValidator(updateCustomSubdomainSchema),
  async (c) => {
    const user = c.get("user");
    if (!user) {
      throw new VnextError("UNAUTHORIZED", "Login required.");
    }
    if (!user.entitlements.allowCustomSubdomain) {
      throw new VnextError("FORBIDDEN", "Custom subdomain is a Pro feature.");
    }
    const project = await requireOwnerProject(c.env, user.id, c.req.param("project_id"));
    const input = c.req.valid("json");
    const db = createDb(c.env);
    const now = new Date();

    if (input.custom_subdomain === null) {
      await db
        .update(projects)
        .set({ customSubdomain: null, updatedAt: now })
        .where(eq(projects.id, project.id));
      if (project.customSubdomain) {
        await c.env.ROUTES.delete(project.customSubdomain);
        await db
          .delete(subdomainBindings)
          .where(
            and(
              eq(subdomainBindings.projectId, project.id),
              eq(subdomainBindings.subdomain, project.customSubdomain),
              eq(subdomainBindings.type, "custom"),
            ),
          );
      }
      return jsonOk(c, {
        custom_subdomain: null,
        url: urlFor(c.env, project.randomSubdomain),
      });
    }

    if (
      input.custom_subdomain === project.randomSubdomain ||
      RESERVED_SUBDOMAINS.has(input.custom_subdomain)
    ) {
      throw new VnextError("SUBDOMAIN_INVALID", "Custom subdomain conflicts with reserved URL.");
    }
    const [existing] = await db
      .select({ id: subdomainBindings.id, projectId: subdomainBindings.projectId })
      .from(subdomainBindings)
      .where(eq(subdomainBindings.subdomain, input.custom_subdomain))
      .limit(1);
    if (existing && existing.projectId !== project.id) {
      throw new VnextError("SUBDOMAIN_TAKEN", "Subdomain is already taken.");
    }

    let insertedBindingId: string | null = null;
    if (!existing) {
      insertedBindingId = createId("bind");
      try {
        await db.insert(subdomainBindings).values({
          id: insertedBindingId,
          projectId: project.id,
          userId: user.id,
          subdomain: input.custom_subdomain,
          type: "custom",
          status: "active",
          createdAt: now,
          updatedAt: now,
        });
      } catch (error) {
        if (isUniqueConstraintError(error)) {
          throw new VnextError("SUBDOMAIN_TAKEN", "Subdomain is already taken.");
        }
        throw error;
      }
    }

    try {
      await db
        .update(projects)
        .set({ customSubdomain: input.custom_subdomain, updatedAt: now })
        .where(eq(projects.id, project.id));
    } catch (error) {
      if (insertedBindingId) {
        await db.delete(subdomainBindings).where(eq(subdomainBindings.id, insertedBindingId));
      }
      throw error;
    }

    if (project.customSubdomain && project.customSubdomain !== input.custom_subdomain) {
      await c.env.ROUTES.delete(project.customSubdomain);
      await db
        .delete(subdomainBindings)
        .where(
          and(
            eq(subdomainBindings.projectId, project.id),
            eq(subdomainBindings.subdomain, project.customSubdomain),
            eq(subdomainBindings.type, "custom"),
          ),
        );
    }
    if (project.currentDeploymentId) {
      const [deployment] = await db
        .select()
        .from(deployments)
        .where(eq(deployments.id, project.currentDeploymentId))
        .limit(1);
      if (deployment?.r2Prefix) {
        const subdomainRoute: Record<string, unknown> = {
          project_id: project.id,
          deployment_id: project.currentDeploymentId,
          r2_prefix: deployment.r2Prefix,
          plan: user.plan,
          show_attribution_badge: user.entitlements.showAttributionBadge,
          plan_expires_at: user.planExpiresAt?.toISOString() ?? null,
          updated_at: now.toISOString(),
        };
        if (project.passwordEnabled && project.accessPassword) {
          subdomainRoute.password_enabled = true;
          subdomainRoute.password = project.accessPassword;
        }
        await c.env.ROUTES.put(input.custom_subdomain, JSON.stringify(subdomainRoute));
      }
    }

    return jsonOk(c, {
      custom_subdomain: input.custom_subdomain,
      url: urlFor(c.env, input.custom_subdomain),
    });
  },
);

projectRoutes.delete("/:project_id", async (c) => {
  const user = c.get("user");
  if (!user) {
    throw new VnextError("UNAUTHORIZED", "Login required.");
  }
  await assertRateLimit(c, `project-delete:${user.id}`, user.entitlements.projectLimit * 2, 3600);
  const project = await requireOwnerProject(c.env, c.get("user")?.id, c.req.param("project_id"));
  await deleteProjectData(c.env, project);
  return jsonOk(c, {});
});

export async function requireOwnerProject(env: Env, userId: string | undefined, projectId: string) {
  if (!userId) {
    throw new VnextError("UNAUTHORIZED", "Login required.");
  }
  const [project] = await createDb(env)
    .select()
    .from(projects)
    .where(and(eq(projects.id, projectId), eq(projects.userId, userId)))
    .limit(1);
  if (!project) {
    throw new VnextError("PROJECT_NOT_FOUND", "Project not found.");
  }
  if (project.status === "deleted") {
    throw new VnextError("PROJECT_DELETED", "Project is deleted.");
  }
  if (project.status === "banned") {
    throw new VnextError("PROJECT_BANNED", "Project is banned.");
  }
  return project;
}

export async function deleteProjectsForUser(env: Env, userId: string) {
  const rows = await createDb(env)
    .select()
    .from(projects)
    .where(
      and(eq(projects.userId, userId), isNull(projects.deletedAt), ne(projects.status, "deleted")),
    );
  let deletedCount = 0;
  for (const project of rows) {
    try {
      await deleteProjectData(env, project);
      deletedCount++;
    } catch (err) {
      console.error("Failed to delete project:", project.id, err);
    }
  }
  return deletedCount;
}
export async function deleteProjectData(env: Env, project: typeof projects.$inferSelect) {
  const db = createDb(env);
  const deploymentRows = await db
    .select({
      id: deployments.id,
      r2Prefix: deployments.r2Prefix,
      sourceZipKey: deployments.sourceZipKey,
    })
    .from(deployments)
    .where(eq(deployments.projectId, project.id));
  const domainRows = await db
    .select({
      id: customDomains.id,
      cfHostnameId: customDomains.cfHostnameId,
    })
    .from(customDomains)
    .where(eq(customDomains.projectId, project.id));
  const now = new Date();

  await db
    .update(projects)
    .set({
      status: "deleted",
      routeStatus: "deleted",
      isOnline: false,
      name: `${project.name}#deleted-${project.id}`,
      customSubdomain: null,
      passwordEnabled: false,
      accessPassword: null,
      deletedAt: project.deletedAt ?? now,
      updatedAt: now,
    })
    .where(eq(projects.id, project.id));
  await deleteProjectRoutes(env, project.id, project.randomSubdomain, project.customSubdomain);
  await Promise.all(domainRows.map((domain) => deleteCustomHostname(env, domain.cfHostnameId)));

  if (domainRows.length > 0) {
    await db.delete(customDomains).where(
      inArray(
        customDomains.id,
        domainRows.map((domain) => domain.id),
      ),
    );
  }
  await db.delete(subdomainBindings).where(eq(subdomainBindings.projectId, project.id));
  await db.delete(dailyProjectStats).where(eq(dailyProjectStats.projectId, project.id));
  if (deploymentRows.length > 0) {
    await db
      .update(deployments)
      .set({ status: "pruned", updatedAt: now })
      .where(eq(deployments.projectId, project.id));
  }

  for (const deployment of deploymentRows) {
    if (deployment.sourceZipKey) {
      await env.TEMP_BUCKET.delete(deployment.sourceZipKey).catch(() => {});
    }
    if (!deployment.r2Prefix) {
      continue;
    }
    await assetMaintenanceQueue(env).send({
      type: "asset_prune",
      project_id: project.id,
      deployment_id: deployment.id,
      r2_prefix: deployment.r2Prefix,
    });
  }
}

export function urlFor(env: Env, subdomain: string): string {
  return `https://${subdomain}.${env.APP_BASE_DOMAIN || "vnxt.cc"}`;
}

async function projectPrimaryUrl(
  env: Env,
  projectId: string,
  customSubdomain: string | null,
  randomSubdomain: string,
): Promise<string> {
  const [activeCustomDomain] = await createDb(env)
    .select({ domain: customDomains.domain })
    .from(customDomains)
    .where(and(eq(customDomains.projectId, projectId), eq(customDomains.status, "active")))
    .orderBy(desc(customDomains.createdAt))
    .limit(1);

  if (activeCustomDomain) {
    return `https://${activeCustomDomain.domain}`;
  }
  return urlFor(env, customSubdomain ?? randomSubdomain);
}

export async function putProjectRoutes(
  env: Env,
  projectId: string,
  randomSubdomain: string,
  customSubdomain: string | null,
  route: Record<string, unknown>,
) {
  const routeJson = JSON.stringify(route);
  const domains = await routeDomainsForProject(env, projectId);
  await Promise.all([
    env.ROUTES.put(randomSubdomain, routeJson),
    customSubdomain ? env.ROUTES.put(customSubdomain, routeJson) : Promise.resolve(),
    ...domains.map((domain) => env.ROUTES.put(domain.domain, routeJson)),
  ]);
}

export async function restoreProPlanDomainEntitlements(env: Env, userId: string) {
  const db = createDb(env);
  const now = new Date();

  // 获取用户所有项目
  const userProjects = await db
    .select({
      id: projects.id,
      currentDeploymentId: projects.currentDeploymentId,
      passwordEnabled: projects.passwordEnabled,
      accessPassword: projects.accessPassword,
    })
    .from(projects)
    .where(and(eq(projects.userId, userId), isNull(projects.deletedAt)));

  if (userProjects.length === 0) {
    return;
  }

  const projectIds = userProjects.map((p) => p.id);

  // 获取所有 "expired_downgrade" 状态的自定义域名
  const expiredDomains = await db
    .select({
      id: customDomains.id,
      domain: customDomains.domain,
      cfHostnameId: customDomains.cfHostnameId,
      projectId: customDomains.projectId,
    })
    .from(customDomains)
    .where(
      and(
        inArray(customDomains.projectId, projectIds),
        eq(customDomains.status, "expired_downgrade"),
      ),
    );

  if (expiredDomains.length === 0) {
    return;
  }

  console.log(`Restoring ${expiredDomains.length} custom domains for user ${userId}`);

  // 获取用户信息（用于更新路由）
  const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);

  for (const domainRow of expiredDomains) {
    // 如果没有 cfHostnameId，无法查询 Cloudflare，直接设置为 pending
    if (!domainRow.cfHostnameId) {
      await db
        .update(customDomains)
        .set({ status: "pending", updatedAt: now })
        .where(eq(customDomains.id, domainRow.id));
      continue;
    }

    try {
      // 查询 Cloudflare 获取真实状态
      const cfRes = await fetch(
        `https://api.cloudflare.com/client/v4/zones/${env.CF_ZONE_ID}/custom_hostnames/${domainRow.cfHostnameId}`,
        {
          headers: { Authorization: `Bearer ${env.CF_API_TOKEN}` },
        },
      );
      const cfBody = (await cfRes.json()) as {
        success: boolean;
        result?: {
          id: string;
          hostname: string;
          status: string;
          ssl?: { status: string };
        };
      };

      if (cfBody.success && cfBody.result) {
        const cfStatus = cfBody.result.status;
        const mappedStatus =
          cfStatus === "active" ? "active" : cfStatus === "pending" ? "pending" : "failed";

        // 更新域名状态
        await db
          .update(customDomains)
          .set({ status: mappedStatus, updatedAt: now })
          .where(eq(customDomains.id, domainRow.id));

        // 如果域名是 active，更新路由
        if (mappedStatus === "active" && user) {
          const project = userProjects.find((p) => p.id === domainRow.projectId);
          if (project?.currentDeploymentId) {
            const [deployment] = await db
              .select({ r2Prefix: deployments.r2Prefix })
              .from(deployments)
              .where(
                and(
                  eq(deployments.id, project.currentDeploymentId),
                  eq(deployments.status, "success"),
                ),
              )
              .limit(1);

            if (deployment?.r2Prefix) {
              const route: Record<string, unknown> = {
                project_id: project.id,
                deployment_id: project.currentDeploymentId,
                r2_prefix: deployment.r2Prefix,
                plan: user.plan ?? "free",
                show_attribution_badge: true,
                plan_expires_at: user.planExpiresAt?.toISOString() ?? null,
                updated_at: now.toISOString(),
              };
              if (project.passwordEnabled && project.accessPassword) {
                route.password_enabled = true;
                route.password = project.accessPassword;
              }
              await env.ROUTES.put(domainRow.domain, JSON.stringify(route));
            }
          }
        }

        console.log(`Domain ${domainRow.domain}: Cloudflare=${cfStatus}, Mapped=${mappedStatus}`);
      } else {
        // Cloudflare 查询失败，设置为 pending
        await db
          .update(customDomains)
          .set({ status: "pending", updatedAt: now })
          .where(eq(customDomains.id, domainRow.id));
      }
    } catch (err) {
      console.error(`Failed to check domain ${domainRow.domain}:`, err);
      // 出错时设置为 pending
      await db
        .update(customDomains)
        .set({ status: "pending", updatedAt: now })
        .where(eq(customDomains.id, domainRow.id));
    }
  }
}

export async function reclaimFreePlanDomainEntitlements(env: Env, userId: string) {
  const db = createDb(env);
  await reclaimFreePlanDomainEntitlementsShared(db, env.ROUTES, userId);
}

export async function reclaimFreePlanDomainEntitlementsWithRouteSync(env: Env, userId: string) {
  await reclaimFreePlanDomainEntitlements(env, userId);
  const db = createDb(env);
  const rows = await db
    .select({
      id: projects.id,
      currentDeploymentId: projects.currentDeploymentId,
      status: projects.status,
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

export async function deleteProjectRoutes(
  env: Env,
  projectId: string,
  randomSubdomain: string,
  customSubdomain: string | null,
) {
  const domains = await createDb(env)
    .select({ domain: customDomains.domain })
    .from(customDomains)
    .where(eq(customDomains.projectId, projectId));
  await Promise.all([
    env.ROUTES.delete(randomSubdomain),
    customSubdomain ? env.ROUTES.delete(customSubdomain) : Promise.resolve(),
    ...domains.map((domain) => env.ROUTES.delete(domain.domain)),
  ]);
}

async function routeDomainsForProject(env: Env, projectId: string) {
  const domains = await createDb(env)
    .select({ domain: customDomains.domain, status: customDomains.status })
    .from(customDomains)
    .where(eq(customDomains.projectId, projectId));
  return domains.filter(
    (domain) => domain.status !== "failed" && domain.status !== "expired_downgrade",
  );
}

export async function deleteCustomHostname(env: Env, cfHostnameId: string | null) {
  if (!cfHostnameId || !env.CF_ZONE_ID || !env.CF_API_TOKEN) {
    return;
  }
  await fetch(
    `https://api.cloudflare.com/client/v4/zones/${env.CF_ZONE_ID}/custom_hostnames/${cfHostnameId}`,
    {
      method: "DELETE",
      headers: { Authorization: `Bearer ${env.CF_API_TOKEN}` },
    },
  ).catch(() => {});
}

async function allocateRandomSubdomain(env: Env): Promise<string> {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const subdomain = createRandomSubdomain();
    const [existing] = await createDb(env)
      .select({ id: subdomainBindings.id })
      .from(subdomainBindings)
      .where(eq(subdomainBindings.subdomain, subdomain))
      .limit(1);
    if (!existing) {
      return subdomain;
    }
  }
  throw new VnextError("INTERNAL_ERROR", "Failed to allocate subdomain.");
}

function normalizeCustomDomain(input: string) {
  const trimmed = input.trim().toLowerCase();
  const withoutProtocol = trimmed.replace(/^[a-z][a-z0-9+.-]*:\/\//, "");
  const withoutPath = withoutProtocol.replace(/[/?#].*$/, "");
  const withoutPort = withoutPath.replace(/:\d+$/, "");
  const domain = withoutPort.replace(/\.$/, "");
  if (!isValidCustomDomain(domain)) {
    throw new VnextError("BAD_REQUEST", "Invalid domain format.");
  }
  return domain;
}

function isValidCustomDomain(domain: string) {
  if (domain.length < 4 || domain.length > 253 || !domain.includes(".")) {
    return false;
  }
  return domain.split(".").every((label) => {
    return label.length > 0 && label.length <= 63 && /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/.test(label);
  });
}

function assertCustomDomainAllowed(env: Env, domain: string) {
  const reservedDomains = [
    env.APP_BASE_DOMAIN,
    env.CF_FALLBACK_DOMAIN,
    hostnameFromUrl(env.WEB_ORIGIN),
    hostnameFromUrl(env.OAUTH_REDIRECT_BASE_URL),
    ...RESERVED_CUSTOM_DOMAIN_SUFFIXES,
  ].filter(Boolean) as string[];
  if (reservedDomains.some((reserved) => domain === reserved || domain.endsWith(`.${reserved}`))) {
    throw new VnextError("SUBDOMAIN_INVALID", "Domain conflicts with a reserved platform domain.");
  }
}

function hostnameFromUrl(value: string | undefined) {
  if (!value) {
    return null;
  }
  try {
    return new URL(value).hostname.toLowerCase();
  } catch {
    return value
      .toLowerCase()
      .replace(/^[a-z][a-z0-9+.-]*:\/\//, "")
      .replace(/[/?#].*$/, "");
  }
}

/* ---------- Custom Domains ---------- */

projectRoutes.get("/:project_id/domains", async (c) => {
  const user = c.get("user");
  if (!user) throw new VnextError("UNAUTHORIZED", "Login required.");
  const project = await requireOwnerProject(c.env, user.id, c.req.param("project_id"));
  const db = createDb(c.env);
  const rows = await db
    .select()
    .from(customDomains)
    .where(eq(customDomains.projectId, project.id))
    .orderBy(desc(customDomains.createdAt));
  return jsonOk(c, {
    items: rows.map((d) => ({
      id: d.id,
      domain: d.domain,
      status: d.status,
      created_at: d.createdAt,
    })),
  });
});

projectRoutes.post(
  "/:project_id/domains",
  jsonValidator(z.object({ domain: z.string().min(1).max(255) })),
  async (c) => {
    const user = c.get("user");
    if (!user) throw new VnextError("UNAUTHORIZED", "Login required.");
    if (!user.entitlements.allowCustomDomain) {
      throw new VnextError("FORBIDDEN", "Custom domain is a Pro feature.");
    }
    const project = await requireOwnerProject(c.env, user.id, c.req.param("project_id"));
    const input = c.req.valid("json");
    const domain = normalizeCustomDomain(input.domain);
    assertCustomDomainAllowed(c.env, domain);
    const db = createDb(c.env);
    if (!c.env.CF_ZONE_ID || !c.env.CF_API_TOKEN) {
      throw new VnextError("INTERNAL_ERROR", "Cloudflare custom hostname is not configured.");
    }
    const [{ domainCount }] = await db
      .select({ domainCount: count() })
      .from(customDomains)
      .where(eq(customDomains.projectId, project.id));
    if (domainCount >= 1) {
      throw new VnextError("FORBIDDEN", "Each project can have at most 1 custom domain.");
    }
    const now = new Date();
    const id = createId("dom");
    try {
      await db.insert(customDomains).values({
        id,
        projectId: project.id,
        userId: user.id,
        domain,
        status: "pending",
        cfHostnameId: null,
        createdAt: now,
        updatedAt: now,
      });
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throw new VnextError("SUBDOMAIN_TAKEN", "Domain is already in use.");
      }
      throw error;
    }

    let cfHostnameId: string | null = null;
    let createdCloudflareHostname = false;
    try {
      const cfHostname = await createOrRecoverCustomHostname(c.env, domain);
      cfHostnameId = cfHostname.id;
      createdCloudflareHostname = cfHostname.created;
      try {
        await db
          .update(customDomains)
          .set({ cfHostnameId, updatedAt: new Date() })
          .where(eq(customDomains.id, id));
      } catch (error) {
        if (createdCloudflareHostname) {
          await deleteCustomHostname(c.env, cfHostnameId);
        }
        throw error;
      }
    } catch (err) {
      await db.delete(customDomains).where(eq(customDomains.id, id));
      if (err instanceof VnextError) {
        throw err;
      }
      throw new VnextError("INTERNAL_ERROR", "Failed to configure Cloudflare.", {
        provider: "cloudflare",
        cause: err instanceof Error ? err.message : String(err),
      });
    }
    if (project.currentDeploymentId) {
      const [deployment] = await db
        .select({ r2Prefix: deployments.r2Prefix })
        .from(deployments)
        .where(
          and(eq(deployments.id, project.currentDeploymentId), eq(deployments.status, "success")),
        )
        .limit(1);
      if (deployment?.r2Prefix) {
        const domainRoute: Record<string, unknown> = {
          project_id: project.id,
          deployment_id: project.currentDeploymentId,
          r2_prefix: deployment.r2Prefix,
          plan: user.plan ?? "free",
          show_attribution_badge: user.entitlements?.showAttributionBadge ?? true,
          plan_expires_at: user.planExpiresAt?.toISOString() ?? null,
          updated_at: now.toISOString(),
        };
        if (project.passwordEnabled && project.accessPassword) {
          domainRoute.password_enabled = true;
          domainRoute.password = project.accessPassword;
        }
        try {
          await c.env.ROUTES.put(domain, JSON.stringify(domainRoute));
        } catch (error) {
          await deleteCustomHostname(c.env, cfHostnameId);
          await db.delete(customDomains).where(eq(customDomains.id, id));
          throw error;
        }
      }
    }
    const cnameTarget = c.env.CF_FALLBACK_DOMAIN ?? "custom.vnxt.cc";
    return jsonOk(c, {
      id,
      domain,
      status: "pending",
      cname: cnameTarget,
      dns_instruction: `Please add a CNAME record: ${domain} → ${cnameTarget}`,
    });
  },
);

async function createOrRecoverCustomHostname(env: Env, domain: string) {
  const createResult = await createCloudflareCustomHostname(env, domain);
  if (createResult.success && createResult.result?.id) {
    return { id: createResult.result.id, created: true };
  }
  const duplicate =
    createResult.status === 409 && createResult.errors.some((error) => error.code === 1406);
  if (!duplicate) {
    throw new VnextError(
      "INTERNAL_ERROR",
      createResult.errors[0]?.message ?? "Failed to configure custom hostname.",
      {
        provider: "cloudflare",
        status: createResult.status,
        errors: createResult.errors,
      },
    );
  }
  const existing = await findCloudflareCustomHostname(env, domain);
  if (!existing) {
    throw new VnextError(
      "INTERNAL_ERROR",
      "Cloudflare custom hostname already exists but could not be found.",
      {
        provider: "cloudflare",
        status: createResult.status,
        errors: createResult.errors,
      },
    );
  }
  return { id: existing.id, created: false };
}

async function createCloudflareCustomHostname(env: Env, domain: string) {
  const response = await fetch(
    `https://api.cloudflare.com/client/v4/zones/${env.CF_ZONE_ID}/custom_hostnames`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.CF_API_TOKEN}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        hostname: domain,
        ssl: { method: "http", type: "dv" },
      }),
    },
  );
  const body = (await parseCloudflareJson(response)) as {
    success: boolean;
    result?: { id: string };
    errors?: Array<{ code?: number; message: string }>;
  };
  return {
    status: response.status,
    success: body.success,
    result: body.result,
    errors: body.errors ?? [],
  };
}

async function findCloudflareCustomHostname(env: Env, domain: string) {
  const url = new URL(
    `https://api.cloudflare.com/client/v4/zones/${env.CF_ZONE_ID}/custom_hostnames`,
  );
  url.searchParams.set("hostname", domain);
  const response = await fetch(url.toString(), {
    headers: { Authorization: `Bearer ${env.CF_API_TOKEN}` },
  });
  const body = (await parseCloudflareJson(response)) as {
    success: boolean;
    result?: Array<{ id: string; hostname: string }>;
    errors?: Array<{ code?: number; message: string }>;
  };
  if (!body.success) {
    throw new VnextError(
      "INTERNAL_ERROR",
      body.errors?.[0]?.message ?? "Failed to find custom hostname.",
      {
        provider: "cloudflare",
        status: response.status,
        errors: body.errors ?? [],
      },
    );
  }
  return body.result?.find((item) => item.hostname.toLowerCase() === domain) ?? null;
}

async function parseCloudflareJson(response: Response) {
  try {
    return await response.json();
  } catch (error) {
    throw new VnextError("INTERNAL_ERROR", "Cloudflare returned an invalid response.", {
      provider: "cloudflare",
      status: response.status,
      cause: error instanceof Error ? error.message : String(error),
    });
  }
}

projectRoutes.delete("/:project_id/domains/:domain", async (c) => {
  const user = c.get("user");
  if (!user) throw new VnextError("UNAUTHORIZED", "Login required.");
  const project = await requireOwnerProject(c.env, user.id, c.req.param("project_id"));
  const domain = c.req.param("domain").toLowerCase();
  const db = createDb(c.env);
  const [row] = await db
    .select()
    .from(customDomains)
    .where(and(eq(customDomains.projectId, project.id), eq(customDomains.domain, domain)))
    .limit(1);
  if (!row) {
    throw new VnextError("NOT_FOUND", "Domain not found.");
  }
  await c.env.ROUTES.delete(domain);
  await deleteCustomHostname(c.env, row.cfHostnameId);
  await db.delete(customDomains).where(eq(customDomains.id, row.id));
  return jsonOk(c, {});
});

/* ---------- Verify Domain ---------- */

projectRoutes.post("/:project_id/domains/:domain/verify", async (c) => {
  const user = c.get("user");
  if (!user) throw new VnextError("UNAUTHORIZED", "Login required.");
  const project = await requireOwnerProject(c.env, user.id, c.req.param("project_id"));
  const domain = c.req.param("domain").toLowerCase();
  const db = createDb(c.env);
  const [row] = await db
    .select()
    .from(customDomains)
    .where(and(eq(customDomains.projectId, project.id), eq(customDomains.domain, domain)))
    .limit(1);
  if (!row) {
    throw new VnextError("NOT_FOUND", "Domain not found.");
  }
  if (!row.cfHostnameId) {
    return jsonOk(c, { status: row.status, ssl_status: null, verification_errors: [] });
  }
  try {
    const cfRes = await fetch(
      `https://api.cloudflare.com/client/v4/zones/${c.env.CF_ZONE_ID}/custom_hostnames/${row.cfHostnameId}`,
      {
        headers: { Authorization: `Bearer ${c.env.CF_API_TOKEN}` },
      },
    );
    const cfBody = (await cfRes.json()) as {
      success: boolean;
      result?: {
        id: string;
        hostname: string;
        status: string;
        ssl?: { status: string };
        verification_errors?: string[];
      };
    };
    if (cfBody.success && cfBody.result) {
      const cfStatus = cfBody.result.status;
      const sslStatus = cfBody.result.ssl?.status ?? null;
      const errors = cfBody.result.verification_errors ?? [];
      const mappedStatus =
        cfStatus === "active" ? "active" : cfStatus === "pending" ? "pending" : "failed";
      await db
        .update(customDomains)
        .set({ status: mappedStatus, updatedAt: new Date() })
        .where(eq(customDomains.id, row.id));
      if (mappedStatus === "active" && project.currentDeploymentId) {
        const [deployment] = await db
          .select({ r2Prefix: deployments.r2Prefix })
          .from(deployments)
          .where(
            and(eq(deployments.id, project.currentDeploymentId), eq(deployments.status, "success")),
          )
          .limit(1);
        if (deployment?.r2Prefix) {
          const verifyRoute: Record<string, unknown> = {
            project_id: project.id,
            deployment_id: project.currentDeploymentId,
            r2_prefix: deployment.r2Prefix,
            plan: user.plan ?? "free",
            show_attribution_badge: user.entitlements?.showAttributionBadge ?? true,
            plan_expires_at: user.planExpiresAt?.toISOString() ?? null,
            updated_at: new Date().toISOString(),
          };
          if (project.passwordEnabled && project.accessPassword) {
            verifyRoute.password_enabled = true;
            verifyRoute.password = project.accessPassword;
          }
          await c.env.ROUTES.put(domain, JSON.stringify(verifyRoute));
        }
      }
      return jsonOk(c, {
        status: mappedStatus,
        ssl_status: sslStatus,
        verification_errors: errors,
        cf_status: cfStatus,
      });
    }
    return jsonOk(c, {
      status: row.status,
      ssl_status: null,
      verification_errors: ["Failed to query Cloudflare."],
    });
  } catch (err) {
    return jsonOk(c, {
      status: row.status,
      ssl_status: null,
      verification_errors: [err instanceof Error ? err.message : "Unknown error"],
    });
  }
});
