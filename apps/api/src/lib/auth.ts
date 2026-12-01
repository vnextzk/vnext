import { VnextError, effectivePlan } from "@vnext/shared";
import { sessions, users } from "@vnext/shared/db/schema";
import { and, eq, gt, isNull, lt, or } from "drizzle-orm";
import type { AuthUser } from "../types.js";
import { sha256Hex } from "./crypto.js";
import { createDb } from "./db.js";
import type { AppContext, AppMiddleware } from "./http.js";
import { readVerifiedSessionToken } from "./http.js";
import { getPlanEntitlements, resolveUserEntitlements } from "./plans.js";

const ACTIVE_UPDATE_INTERVAL_MS = 30 * 60 * 1000;

export const requireUser: AppMiddleware = async (c, next) => {
  const user = await authenticate(c);
  c.set("user", user);
  await next();
};

export async function authenticate(c: AppContext): Promise<AuthUser> {
  const authorization = c.req.header("authorization");
  if (authorization?.startsWith("Bearer ")) {
    return authenticateCli(c, authorization.slice("Bearer ".length).trim());
  }
  return authenticateWeb(c);
}

async function authenticateWeb(c: AppContext): Promise<AuthUser> {
  const token = await readVerifiedSessionToken(c);
  if (!token) {
    throw new VnextError("UNAUTHORIZED", "Login required.");
  }
  const db = createDb(c.env);
  const [row] = await db
    .select({
      id: users.id,
      username: users.username,
      email: users.email,
      planId: users.planId,
      plan: users.plan,
      planExpiresAt: users.planExpiresAt,
      status: users.status,
      lastActiveAt: users.lastActiveAt,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(
      and(
        eq(sessions.sessionHash, await sha256Hex(token)),
        isNull(sessions.revokedAt),
        gt(sessions.expiresAt, new Date()),
        eq(users.status, "active"),
      ),
    )
    .limit(1);
  if (!row) {
    throw new VnextError("UNAUTHORIZED", "Login required.");
  }
  await touchUserActivity(db, row.id, row.lastActiveAt);
  const plan = effectivePlan(row.plan, row.planExpiresAt);
  const planId = row.planExpiresAt && row.planExpiresAt <= new Date() ? "plan_free" : row.planId;
  return {
    id: row.id,
    username: row.username,
    email: row.email,
    plan,
    planId,
    planExpiresAt: row.planExpiresAt,
    status: row.status,
    entitlements: await getPlanEntitlements(c.env, planId),
  };
}

async function authenticateCli(c: AppContext, token: string) {
  if (!token) {
    throw new VnextError("TOKEN_REQUIRED", "CLI token required.");
  }
  const db = createDb(c.env);
  const [user] = await db
    .select()
    .from(users)
    .where(and(eq(users.cliToken, token), eq(users.status, "active")))
    .limit(1);
  if (!user) {
    throw new VnextError("TOKEN_INVALID", "Invalid CLI token.");
  }
  await touchUserActivity(db, user.id, user.lastActiveAt, { cli: true });
  return {
    id: user.id,
    username: user.username,
    email: user.email,
    plan: effectivePlan(user.plan, user.planExpiresAt),
    planId: user.planId,
    planExpiresAt: user.planExpiresAt,
    status: user.status,
    entitlements: await resolveUserEntitlements(c.env, user.id),
  };
}

async function touchUserActivity(
  db: ReturnType<typeof createDb>,
  userId: string,
  lastActiveAt: Date | null,
  options: { cli?: boolean } = {},
) {
  const now = new Date();
  const update: { updatedAt: Date; lastActiveAt: Date; tokenLastUsedAt?: Date } = {
    updatedAt: now,
    lastActiveAt: now,
  };
  if (options.cli) {
    update.tokenLastUsedAt = now;
  }
  if (lastActiveAt && now.getTime() - lastActiveAt.getTime() < ACTIVE_UPDATE_INTERVAL_MS) {
    return;
  }
  await db
    .update(users)
    .set(update)
    .where(
      and(
        eq(users.id, userId),
        or(
          isNull(users.lastActiveAt),
          lt(users.lastActiveAt, new Date(now.getTime() - ACTIVE_UPDATE_INTERVAL_MS)),
        ),
      ),
    );
}
