import { VnextError, createCliToken, createId } from "@vnext/shared";
import { cliDeviceAuthorizations, users } from "@vnext/shared/db/schema";
import { and, eq, gt } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { requireUser } from "../lib/auth.js";
import { createDb } from "../lib/db.js";
import { jsonOk } from "../lib/http.js";
import { jsonValidator } from "../lib/validation.js";
import type { Env, Variables } from "../types.js";

export const cliRoutes = new Hono<{ Bindings: Env; Variables: Variables }>();

const DEVICE_AUTH_EXPIRES_SECONDS = 10 * 60;
const DEVICE_AUTH_POLL_INTERVAL_SECONDS = 3;

const createDeviceAuthorizationSchema = z.object({
  client_name: z.string().min(1).max(80).optional(),
});

const pollDeviceAuthorizationSchema = z.object({
  device_code: z.string().min(20).max(160),
});

const approveDeviceAuthorizationSchema = z
  .object({
    anonymous_id: z.string().max(120).nullable().optional(),
    session_id: z.string().max(120).nullable().optional(),
  })
  .default({});

cliRoutes.post(
  "/device-authorizations",
  jsonValidator(createDeviceAuthorizationSchema),
  async (c) => {
    const input = c.req.valid("json");
    const db = createDb(c.env);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + DEVICE_AUTH_EXPIRES_SECONDS * 1000);
    const deviceCode = createOpaqueCode("vnext_device", 32);
    const userCode = await createUniqueUserCode(c.env);

    await db.insert(cliDeviceAuthorizations).values({
      id: createId("cli_auth"),
      deviceCode,
      userCode,
      status: "pending",
      clientName: input.client_name ?? "vnext CLI",
      expiresAt,
      createdAt: now,
      updatedAt: now,
    });
    const webOrigin = c.env.WEB_ORIGIN || "https://vnext.cc";
    return jsonOk(c, {
      device_code: deviceCode,
      user_code: userCode,
      verification_uri: `${webOrigin}/cli/authorize`,
      verification_uri_complete: `${webOrigin}/cli/authorize?code=${encodeURIComponent(userCode)}`,
      expires_in: DEVICE_AUTH_EXPIRES_SECONDS,
      interval: DEVICE_AUTH_POLL_INTERVAL_SECONDS,
    });
  },
);

cliRoutes.post(
  "/device-authorizations/token",
  jsonValidator(pollDeviceAuthorizationSchema),
  async (c) => {
    const input = c.req.valid("json");
    const db = createDb(c.env);
    const [authorization] = await db
      .select()
      .from(cliDeviceAuthorizations)
      .where(eq(cliDeviceAuthorizations.deviceCode, input.device_code))
      .limit(1);

    if (!authorization) {
      throw new VnextError("TOKEN_INVALID", "Invalid CLI authorization.");
    }
    if (authorization.expiresAt <= new Date()) {
      await db
        .update(cliDeviceAuthorizations)
        .set({ status: "expired", updatedAt: new Date() })
        .where(eq(cliDeviceAuthorizations.id, authorization.id));
      throw new VnextError("AUTHORIZATION_EXPIRED", "CLI authorization expired.");
    }
    await db
      .update(cliDeviceAuthorizations)
      .set({ lastPolledAt: new Date(), updatedAt: new Date() })
      .where(eq(cliDeviceAuthorizations.id, authorization.id));

    if (authorization.status !== "approved" || !authorization.approvedByUserId) {
      throw new VnextError("AUTHORIZATION_PENDING", "CLI authorization pending.", {
        interval: DEVICE_AUTH_POLL_INTERVAL_SECONDS,
      });
    }

    const [user] = await db
      .select({
        id: users.id,
        username: users.username,
        email: users.email,
        plan: users.plan,
        cliToken: users.cliToken,
      })
      .from(users)
      .where(and(eq(users.id, authorization.approvedByUserId), eq(users.status, "active")))
      .limit(1);

    if (!user) {
      throw new VnextError("TOKEN_INVALID", "CLI authorization user is invalid.");
    }

    let token = user.cliToken;
    if (!token) {
      token = createCliToken();
      await db
        .update(users)
        .set({ cliToken: token, tokenResetAt: new Date(), updatedAt: new Date() })
        .where(eq(users.id, user.id));
    }

    return jsonOk(c, {
      token,
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        plan: user.plan,
      },
    });
  },
);

cliRoutes.get("/device-authorizations/:user_code", requireUser, async (c) => {
  const userCode = c.req.param("user_code").trim().toUpperCase();
  const [authorization] = await createDb(c.env)
    .select({
      userCode: cliDeviceAuthorizations.userCode,
      status: cliDeviceAuthorizations.status,
      clientName: cliDeviceAuthorizations.clientName,
      expiresAt: cliDeviceAuthorizations.expiresAt,
      approvedAt: cliDeviceAuthorizations.approvedAt,
    })
    .from(cliDeviceAuthorizations)
    .where(
      and(
        eq(cliDeviceAuthorizations.userCode, userCode),
        gt(cliDeviceAuthorizations.expiresAt, new Date()),
      ),
    )
    .limit(1);

  if (!authorization) {
    throw new VnextError("NOT_FOUND", "CLI authorization not found.");
  }
  return jsonOk(c, {
    user_code: authorization.userCode,
    status: authorization.status,
    client_name: authorization.clientName,
    expires_at: authorization.expiresAt,
    approved_at: authorization.approvedAt,
  });
});

cliRoutes.post(
  "/device-authorizations/:user_code/approve",
  requireUser,
  jsonValidator(approveDeviceAuthorizationSchema),
  async (c) => {
    const user = c.get("user");
    if (!user) {
      throw new VnextError("UNAUTHORIZED", "Login required.");
    }
    const input = c.req.valid("json");
    const userCode = c.req.param("user_code").trim().toUpperCase();
    const db = createDb(c.env);
    const [authorization] = await db
      .select()
      .from(cliDeviceAuthorizations)
      .where(
        and(
          eq(cliDeviceAuthorizations.userCode, userCode),
          gt(cliDeviceAuthorizations.expiresAt, new Date()),
        ),
      )
      .limit(1);

    if (!authorization) {
      throw new VnextError("NOT_FOUND", "CLI authorization not found.");
    }
    if (authorization.status === "approved") {
      return jsonOk(c, { user_code: userCode, status: "approved" });
    }
    if (authorization.status !== "pending") {
      throw new VnextError("BAD_REQUEST", "CLI authorization cannot be approved.", {
        status: authorization.status,
      });
    }

    const now = new Date();
    await db
      .update(cliDeviceAuthorizations)
      .set({
        status: "approved",
        approvedByUserId: user.id,
        approvedAt: now,
        updatedAt: now,
      })
      .where(eq(cliDeviceAuthorizations.id, authorization.id));
    return jsonOk(c, { user_code: userCode, status: "approved" });
  },
);

async function createUniqueUserCode(env: Env) {
  const db = createDb(env);
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const code = createUserCode();
    const [existing] = await db
      .select({ id: cliDeviceAuthorizations.id })
      .from(cliDeviceAuthorizations)
      .where(
        and(
          eq(cliDeviceAuthorizations.userCode, code),
          gt(cliDeviceAuthorizations.expiresAt, new Date()),
        ),
      )
      .limit(1);
    if (!existing) {
      return code;
    }
  }
  throw new VnextError("INTERNAL_ERROR", "Failed to create CLI authorization code.");
}

function createUserCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join("");
}

function createOpaqueCode(prefix: string, size: number) {
  const alphabet = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";
  const bytes = new Uint8Array(size);
  crypto.getRandomValues(bytes);
  const value = Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join("");
  return `${prefix}_${value}`;
}
