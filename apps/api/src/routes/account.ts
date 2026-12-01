import { VnextError, createId, redeemCodeSchema } from "@vnext/shared";
import {
  deployments,
  oauthAccounts,
  planEntitlementEvents,
  redeemCodeUses,
  redeemCodes,
  users,
} from "@vnext/shared/db/schema";
import { and, count, eq, gte } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { requireUser } from "../lib/auth.js";
import { hashPassword, verifyPassword } from "../lib/crypto.js";
import { createDb } from "../lib/db.js";
import { jsonOk } from "../lib/http.js";
import { assertRateLimit } from "../lib/rate-limit.js";
import { applyPlanChangeSideEffects } from "../lib/route-sync.js";
import { jsonValidator } from "../lib/validation.js";
import type { Env, Variables } from "../types.js";

export const accountRoutes = new Hono<{ Bindings: Env; Variables: Variables }>();

const changePasswordSchema = z.object({
  current_password: z.string().min(1).max(128),
  new_password: z.string().min(8).max(128),
});

accountRoutes.use("*", requireUser);

accountRoutes.get("/me", async (c) => {
  const user = c.get("user");
  const db = createDb(c.env);
  const [row] = user
    ? await db
        .select({
          emailVerifiedAt: users.emailVerifiedAt,
          planExpiresAt: users.planExpiresAt,
          status: users.status,
          createdAt: users.createdAt,
          updatedAt: users.updatedAt,
        })
        .from(users)
        .where(eq(users.id, user.id))
        .limit(1)
    : [];
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const [deployStats] = user
    ? await db
        .select({ deployCount: count() })
        .from(deployments)
        .where(and(eq(deployments.userId, user.id), gte(deployments.createdAt, todayStart)))
    : [];
  const oauthRows = user
    ? await db
        .select({ provider: oauthAccounts.provider, email: oauthAccounts.email })
        .from(oauthAccounts)
        .where(eq(oauthAccounts.userId, user.id))
    : [];
  return jsonOk(c, {
    id: user?.id,
    username: user?.username,
    email: user?.email,
    plan: user?.plan,
    email_verified: Boolean(row?.emailVerifiedAt),
    plan_expires_at: row?.planExpiresAt ?? null,
    status: row?.status ?? "active",
    created_at: row?.createdAt ?? null,
    updated_at: row?.updatedAt ?? null,
    deploys_today: deployStats?.deployCount ?? 0,
    oauth_accounts: oauthRows,
  });
});

accountRoutes.get("/cli-token", async (c) => {
  const user = c.get("user");
  if (!user) {
    throw new VnextError("UNAUTHORIZED", "Login required.");
  }
  const [row] = await createDb(c.env)
    .select({
      token: users.cliToken,
      tokenLastUsedAt: users.tokenLastUsedAt,
      tokenResetAt: users.tokenResetAt,
    })
    .from(users)
    .where(eq(users.id, user.id))
    .limit(1);
  return jsonOk(c, {
    token: row?.token,
    token_last_used_at: row?.tokenLastUsedAt,
    token_reset_at: row?.tokenResetAt,
  });
});

accountRoutes.post("/cli-token/reset", async (c) => {
  const user = c.get("user");
  if (!user) {
    throw new VnextError("UNAUTHORIZED", "Login required.");
  }
  const now = new Date();
  await createDb(c.env)
    .update(users)
    .set({ cliToken: null, tokenResetAt: now, updatedAt: now })
    .where(eq(users.id, user.id));
  return jsonOk(c, { revoked: true });
});

accountRoutes.post("/password", jsonValidator(changePasswordSchema), async (c) => {
  const user = c.get("user");
  if (!user) {
    throw new VnextError("UNAUTHORIZED", "Login required.");
  }
  await assertRateLimit(c, `password-change:${user.id}`, 8, 3600);
  const input = c.req.valid("json");
  const db = createDb(c.env);
  const [row] = await db
    .select({ passwordHash: users.passwordHash })
    .from(users)
    .where(eq(users.id, user.id))
    .limit(1);
  if (!row?.passwordHash) {
    throw new VnextError("BAD_REQUEST", "This account does not have a password.");
  }
  if (!(await verifyPassword(row.passwordHash, input.current_password))) {
    throw new VnextError("LOGIN_FAILED", "Invalid account or password.");
  }
  await db
    .update(users)
    .set({ passwordHash: await hashPassword(input.new_password), updatedAt: new Date() })
    .where(eq(users.id, user.id));
  return jsonOk(c, {});
});

accountRoutes.post("/redeem-code", jsonValidator(redeemCodeSchema), async (c) => {
  const user = c.get("user");
  if (!user) {
    throw new VnextError("UNAUTHORIZED", "Login required.");
  }
  const code = c.req.valid("json").code.trim();
  const db = createDb(c.env);
  const [redeemCode] = await db
    .select()
    .from(redeemCodes)
    .where(eq(redeemCodes.code, code))
    .limit(1);
  if (!redeemCode) {
    throw new VnextError("REDEEM_CODE_INVALID", "Redeem code is invalid.");
  }
  if (redeemCode.status !== "active") {
    throw new VnextError("REDEEM_CODE_DISABLED", "Redeem code is disabled.");
  }
  if (redeemCode.expiresAt && redeemCode.expiresAt < new Date()) {
    throw new VnextError("REDEEM_CODE_EXPIRED", "Redeem code has expired.");
  }
  if (redeemCode.usedCount >= redeemCode.maxUses) {
    throw new VnextError("REDEEM_CODE_QUOTA_EXCEEDED", "Redeem code usage limit reached.");
  }

  const now = new Date();
  const currentPlanExpiresAt = await currentPlanExpiry(c.env, user.id, now);
  const baseTime =
    currentPlanExpiresAt && currentPlanExpiresAt > now
      ? currentPlanExpiresAt.getTime()
      : now.getTime();
  const planExpiresAt = new Date(baseTime + redeemCode.durationDays * 24 * 60 * 60 * 1000);
  const useId = createId("rcu");

  try {
    await db.insert(redeemCodeUses).values({
      id: useId,
      redeemCodeId: redeemCode.id,
      userId: user.id,
      createdAt: now,
    });
  } catch {
    throw new VnextError("REDEEM_CODE_USED", "Redeem code already used.");
  }
  const incrementResult = await c.env.DB.prepare(
    `
      UPDATE redeem_codes
      SET used_count = used_count + 1, updated_at = ?
      WHERE id = ?
        AND status = 'active'
        AND used_count < max_uses
        AND (expires_at IS NULL OR expires_at > ?)
    `,
  )
    .bind(now.getTime(), redeemCode.id, now.getTime())
    .run();
  if ((incrementResult.meta.changes ?? 0) !== 1) {
    await db.delete(redeemCodeUses).where(eq(redeemCodeUses.id, useId));
    await assertRedeemCodeStillUsable(c.env, redeemCode.id, now);
    throw new VnextError("REDEEM_CODE_QUOTA_EXCEEDED", "Redeem code usage limit reached.");
  }
  await db
    .update(users)
    .set({
      plan: redeemCode.plan,
      planId: planIdForCode(redeemCode.plan),
      planExpiresAt,
      updatedAt: now,
    })
    .where(eq(users.id, user.id));
  await db.insert(planEntitlementEvents).values({
    id: createId("pee"),
    userId: user.id,
    eventType: user.plan === "pro" ? "redeem_renew" : "redeem_upgrade",
    sourceType: "redeem_code",
    sourceId: useId,
    fromPlan: user.plan,
    toPlan: redeemCode.plan,
    fromPlanExpiresAt: currentPlanExpiresAt,
    toPlanExpiresAt: planExpiresAt,
    payloadJson: { redeem_code_id: redeemCode.id },
    createdAt: now,
  });
  await applyPlanChangeSideEffects(c.env, user.id, redeemCode.plan);

  return jsonOk(c, {
    plan: redeemCode.plan,
    plan_expires_at: planExpiresAt,
  });
});

async function assertRedeemCodeStillUsable(env: Env, redeemCodeId: string, now: Date) {
  const [redeemCode] = await createDb(env)
    .select()
    .from(redeemCodes)
    .where(eq(redeemCodes.id, redeemCodeId))
    .limit(1);
  if (!redeemCode) {
    throw new VnextError("REDEEM_CODE_INVALID", "Redeem code is invalid.");
  }
  if (redeemCode.status !== "active") {
    throw new VnextError("REDEEM_CODE_DISABLED", "Redeem code is disabled.");
  }
  if (redeemCode.expiresAt && redeemCode.expiresAt < now) {
    throw new VnextError("REDEEM_CODE_EXPIRED", "Redeem code has expired.");
  }
}

function planIdForCode(plan: string) {
  return plan === "pro" ? "plan_pro" : "plan_free";
}

async function currentPlanExpiry(env: Env, userId: string | undefined, now: Date) {
  if (!userId) {
    return null;
  }
  const [row] = await createDb(env)
    .select({ planExpiresAt: users.planExpiresAt })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  return row?.planExpiresAt ?? null;
}
