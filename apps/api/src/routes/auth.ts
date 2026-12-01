import {
  VnextError,
  createCliToken,
  createId,
  createSessionToken,
  effectivePlan,
  loginSchema,
  passwordResetCompleteSchema,
  passwordResetSendEmailSchema,
  powSolutionSchema,
  registerCompleteSchema,
  registerStartSchema,
  TERMS_VERSION,
} from "@vnext/shared";
import {
  emailCodes,
  emailSendLogs,
  oauthAccounts,
  pendingRegistrations,
  sessions,
  users,
} from "@vnext/shared/db/schema";
import { GitHub, Google, generateCodeVerifier, generateState } from "arctic";
import { and, desc, eq, gt, isNull, or } from "drizzle-orm";
import { Hono } from "hono";
import { getCookie } from "hono/cookie";
import { authenticate } from "../lib/auth.js";
import { hashPassword, hmacSha256Hex, sha256Hex, verifyPassword } from "../lib/crypto.js";
import { createDb } from "../lib/db.js";
import { sendEmail } from "../lib/email.js";
import { buildEmailContent } from "../lib/email-templates.js";
import { isUniqueConstraintError } from "../lib/errors.js";
import {
  type AppContext,
  clearCookie,
  clearSessionCookie,
  clientIp,
  jsonOk,
  readSignedCookie,
  readVerifiedSessionToken,
  writeSessionCookie,
  writeSignedCookie,
} from "../lib/http.js";
import { assertRateLimit } from "../lib/rate-limit.js";
import { jsonValidator } from "../lib/validation.js";
import type { Env, Variables } from "../types.js";
async function getRateLimitConfig(cfg: KVNamespace) {
  const [reg, login, emailPerMin, emailPerDay, emailValidity] = await Promise.all([
    cfg.get("rate_limit_register"),
    cfg.get("rate_limit_login"),
    cfg.get("rate_limit_email_code"),
    cfg.get("email_code_per_day"),
    cfg.get("email_code_validity_minutes"),
  ]);
  return {
    registerPerHour: Number(reg ?? "10"),
    loginPerHour: Number(login ?? "20"),
    emailPerMinute: Number(emailPerMin ?? "1"),
    emailPerDay: Number(emailPerDay ?? "5"),
    emailValidityMs: Number(emailValidity ?? "5") * 60 * 1000,
  };
}

export const authRoutes = new Hono<{ Bindings: Env; Variables: Variables }>();

const POW_DIFFICULTY = 4;
const POW_EXPIRES_SECONDS = 5 * 60;

type UserIdentity = {
  username?: string | null;
  email: string;
};

type OAuthProvider = "github" | "google";

type OAuthProfile = {
  provider: OAuthProvider;
  providerUserId: string;
  email: string;
  emailVerified: boolean;
  usernameHint: string;
};

authRoutes.get("/pow/challenge", async (c) => {
  const nonce = createPowNonce();
  const expiresAt = new Date(Date.now() + POW_EXPIRES_SECONDS * 1000).toISOString();
  const challengeId = createId("pow");
  const payload = `${challengeId}.${nonce}.${POW_DIFFICULTY}.${expiresAt}`;
  return jsonOk(c, {
    challenge_id: challengeId,
    nonce,
    difficulty: POW_DIFFICULTY,
    expires_at: expiresAt,
    signature: await hmacSha256Hex(c.env.SESSION_SECRET, payload),
  });
});

authRoutes.post("/register/start", jsonValidator(registerStartSchema), async (c) => {
  const regEnabled = (await c.env.CONFIG.get("registration_enabled")) !== "false";
  if (!regEnabled) {
    throw new VnextError("REGISTRATION_DISABLED", "Registration is disabled.");
  }
  const input = c.req.valid("json");
  if (input.agreed_terms !== true) {
    throw new VnextError("TERMS_NOT_ACCEPTED", "Terms must be accepted.");
  }
  const rlCfg = await getRateLimitConfig(c.env.CONFIG);
  await assertRateLimit(c, `register-ip:${clientIp(c)}`, rlCfg.registerPerHour, 3600);
  await assertHumanCheck(c, input);

  const db = createDb(c.env);
  const [existing] = await db
    .select({ email: users.email })
    .from(users)
    .where(eq(users.email, input.email))
    .limit(1);
  if (existing) {
    throw duplicateIdentityError(existing, input);
  }

  const username = await createAvailableUsername(c, input.email.split("@")[0] ?? "user");
  const registrationId = createId("reg");
  const now = new Date();
  await db.insert(pendingRegistrations).values({
    id: registrationId,
    username,
    email: input.email,
    passwordHash: await hashPassword(input.password),
    agreedTermsAt: now,
    agreedTermsVersion: input.agreed_terms_version ?? TERMS_VERSION,
    expiresAt: new Date(now.getTime() + 15 * 60 * 1000),
    ip: clientIp(c),
    createdAt: now,
  });

  try {
    await sendEmailCode(c, input.email, "register");
  } catch (error) {
    await db.delete(pendingRegistrations).where(eq(pendingRegistrations.id, registrationId));
    throw error;
  }
  return jsonOk(c, { registration_id: registrationId, cooldown_seconds: 60 });
});

authRoutes.post("/register/complete", jsonValidator(registerCompleteSchema), async (c) => {
  const regEnabled = (await c.env.CONFIG.get("registration_enabled")) !== "false";
  if (!regEnabled) {
    throw new VnextError("REGISTRATION_DISABLED", "Registration is disabled.");
  }
  const input = c.req.valid("json");
  const db = createDb(c.env);
  const [pending] = await db
    .select()
    .from(pendingRegistrations)
    .where(
      and(
        eq(pendingRegistrations.id, input.registration_id),
        isNull(pendingRegistrations.consumedAt),
        gt(pendingRegistrations.expiresAt, new Date()),
      ),
    )
    .limit(1);
  if (!pending) {
    throw new VnextError("REGISTRATION_EXPIRED", "Registration expired.");
  }

  await verifyEmailCode(c, pending.email, "register", input.email_code);

  const [existingEmail] = await db
    .select({ email: users.email })
    .from(users)
    .where(eq(users.email, pending.email))
    .limit(1);
  if (existingEmail) {
    throw duplicateIdentityError(existingEmail, pending);
  }

  const now = new Date();
  const userId = createId("u");
  const cliToken = createCliToken();
  const username = await createAvailableUsername(c, pending.email.split("@")[0] ?? "user");
  try {
    await db.insert(users).values({
      id: userId,
      username,
      passwordHash: pending.passwordHash,
      email: pending.email,
      emailVerifiedAt: now,
      agreedTermsAt: pending.agreedTermsAt ?? now,
      agreedTermsVersion: pending.agreedTermsVersion ?? TERMS_VERSION,
      planId: "plan_free",
      plan: "free",
      status: "active",
      cliToken,
      tokenResetAt: now,
      lastActiveAt: now,
      createdAt: now,
      updatedAt: now,
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new VnextError("USERNAME_TAKEN", "Username or email already exists.");
    }
    throw error;
  }
  await db
    .update(pendingRegistrations)
    .set({ consumedAt: now })
    .where(eq(pendingRegistrations.id, input.registration_id));
  await createWebSession(c, userId);
  return jsonOk(c, {
    user: { id: userId, username, plan: "free" },
    cli_token: cliToken,
  });
});

authRoutes.post("/login", jsonValidator(loginSchema), async (c) => {
  const input = c.req.valid("json");
  const rlCfg = await getRateLimitConfig(c.env.CONFIG);
  await assertRateLimit(c, `login-ip:${clientIp(c)}`, rlCfg.loginPerHour, 3600);
  const db = createDb(c.env);
  const account = input.account.trim();
  const [user] = await db
    .select()
    .from(users)
    .where(account.includes("@") ? eq(users.email, account) : eq(users.username, account))
    .limit(1);
  if (!user || user.status !== "active") {
    throw new VnextError("LOGIN_FAILED", "Invalid account or password.");
  }
  if (!(await verifyPassword(user.passwordHash, input.password))) {
    throw new VnextError("LOGIN_FAILED", "Invalid account or password.");
  }
  await createWebSession(c, user.id);
  return jsonOk(c, {
    user: {
      id: user.id,
      username: user.username,
      plan: effectivePlan(user.plan, user.planExpiresAt),
    },
  });
});

authRoutes.post(
  "/password-reset/send-email",
  jsonValidator(passwordResetSendEmailSchema),
  async (c) => {
    const input = c.req.valid("json");
    await assertHumanCheck(c, input);
    await assertRateLimit(c, `password-reset-ip:${clientIp(c)}`, 10, 3600);

    const [user] = await createDb(c.env)
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, input.email))
      .limit(1);
    if (user) {
      await sendEmailCode(c, input.email, "reset_password");
    }
    return jsonOk(c, { cooldown_seconds: 60 });
  },
);

authRoutes.post(
  "/password-reset/complete",
  jsonValidator(passwordResetCompleteSchema),
  async (c) => {
    const input = c.req.valid("json");
    const db = createDb(c.env);
    const [user] = await db.select().from(users).where(eq(users.email, input.email)).limit(1);
    if (!user || user.status !== "active") {
      throw new VnextError("EMAIL_CODE_INVALID", "Invalid verification code.");
    }
    await verifyEmailCode(c, input.email, "reset_password", input.email_code);
    const now = new Date();
    await db
      .update(users)
      .set({ passwordHash: await hashPassword(input.new_password), updatedAt: now })
      .where(eq(users.id, user.id));
    await db.update(sessions).set({ revokedAt: now }).where(eq(sessions.userId, user.id));
    return jsonOk(c, {});
  },
);

authRoutes.get("/me", async (c) => {
  try {
    const user = await authenticate(c);
    const [row] = await createDb(c.env)
      .select({ emailVerifiedAt: users.emailVerifiedAt, planExpiresAt: users.planExpiresAt })
      .from(users)
      .where(eq(users.id, user.id))
      .limit(1);
    return jsonOk(c, {
      id: user.id,
      username: user.username,
      email: user.email,
      plan: user.plan,
      email_verified: Boolean(row?.emailVerifiedAt),
      plan_expires_at: row?.planExpiresAt ?? null,
    });
  } catch {
    return jsonOk(c, null);
  }
});

authRoutes.post("/logout", async (c) => {
  const token = await readVerifiedSessionToken(c);
  if (token) {
    await createDb(c.env)
      .update(sessions)
      .set({ revokedAt: new Date() })
      .where(eq(sessions.sessionHash, await sha256Hex(token)));
  }
  clearSessionCookie(c);
  return jsonOk(c, {});
});

authRoutes.get("/oauth/:provider/start", async (c) => {
  const provider = readOAuthProvider(c.req.param("provider"));
  await assertOAuthRateLimit(c, provider);
  const state = generateState();
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
  await writeSignedCookie(c, oauthStateCookie(provider), state, expiresAt);

  if (provider === "google") {
    const codeVerifier = generateCodeVerifier();
    await writeSignedCookie(c, oauthVerifierCookie(provider), codeVerifier, expiresAt);
    const url = googleClient(c).createAuthorizationURL(state, codeVerifier, [
      "openid",
      "email",
      "profile",
    ]);
    return c.redirect(url.toString());
  }

  const url = githubClient(c).createAuthorizationURL(state, ["read:user", "user:email"]);
  return c.redirect(url.toString());
});

authRoutes.get("/oauth/:provider/callback", async (c) => {
  const provider = readOAuthProvider(c.req.param("provider"));
  const code = c.req.query("code");
  const state = c.req.query("state");
  const storedState = await readOAuthCookie(c, oauthStateCookie(provider));
  clearCookie(c, oauthStateCookie(provider));
  if (!code || !state || !storedState || state !== storedState) {
    throw new VnextError("BAD_REQUEST", "Invalid OAuth callback.");
  }

  const profile =
    provider === "google" ? await readGoogleProfile(c, code) : await readGitHubProfile(c, code);
  if (!profile.emailVerified) {
    throw new VnextError("BAD_REQUEST", "OAuth email is not verified.");
  }
  const userId = await resolveOAuthUser(c, profile);
  await createWebSession(c, userId);
  return c.redirect(new URL("/?login=oauth", c.env.WEB_ORIGIN || "https://vnext.cc").toString());
});

async function createWebSession(c: AppContext, userId: string) {
  const token = createSessionToken();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
  const db = createDb(c.env);
  await db.insert(sessions).values({
    id: createId("sess"),
    userId,
    sessionHash: await sha256Hex(token),
    expiresAt,
    ip: clientIp(c),
    userAgent: c.req.header("user-agent"),
    createdAt: now,
    lastSeenAt: now,
  });
  await db.update(users).set({ lastActiveAt: now, updatedAt: now }).where(eq(users.id, userId));
  await writeSessionCookie(c, token, expiresAt);
}

function readOAuthProvider(value: string): OAuthProvider {
  if (value === "github" || value === "google") {
    return value;
  }
  throw new VnextError("BAD_REQUEST", "Unsupported OAuth provider.");
}

async function assertOAuthRateLimit(c: AppContext, provider: OAuthProvider) {
  await assertRateLimit(c, `oauth-start:${provider}:${clientIp(c)}`, 30, 3600);
}

function oauthStateCookie(provider: OAuthProvider) {
  return `vnext_oauth_${provider}_state`;
}

function oauthVerifierCookie(provider: OAuthProvider) {
  return `vnext_oauth_${provider}_verifier`;
}

async function readOAuthCookie(c: AppContext, name: string) {
  if (!getCookie(c, name)) {
    return undefined;
  }
  return readSignedCookie(c, name);
}

function oauthRedirectUri(c: AppContext, provider: OAuthProvider) {
  const base = c.env.OAUTH_REDIRECT_BASE_URL || new URL(c.req.url).origin;
  return `${base.replace(/\/+$/, "")}/api/auth/oauth/${provider}/callback`;
}

function githubClient(c: AppContext) {
  if (!c.env.GITHUB_CLIENT_ID || !c.env.GITHUB_CLIENT_SECRET) {
    throw new VnextError("INTERNAL_ERROR", "GitHub OAuth is not configured.");
  }
  return new GitHub(
    c.env.GITHUB_CLIENT_ID,
    c.env.GITHUB_CLIENT_SECRET,
    oauthRedirectUri(c, "github"),
  );
}

function googleClient(c: AppContext) {
  if (!c.env.GOOGLE_CLIENT_ID || !c.env.GOOGLE_CLIENT_SECRET) {
    throw new VnextError("INTERNAL_ERROR", "Google OAuth is not configured.");
  }
  return new Google(
    c.env.GOOGLE_CLIENT_ID,
    c.env.GOOGLE_CLIENT_SECRET,
    oauthRedirectUri(c, "google"),
  );
}

async function readGitHubProfile(c: AppContext, code: string): Promise<OAuthProfile> {
  const tokens = await githubClient(c).validateAuthorizationCode(code);
  const headers = {
    accept: "application/vnd.github+json",
    authorization: `Bearer ${tokens.accessToken()}`,
    "user-agent": "vnext-api",
  };
  const user = await fetchJson<GitHubUser>("https://api.github.com/user", { headers });
  const emails = await fetchJson<GitHubEmail[]>("https://api.github.com/user/emails", { headers });
  const email =
    emails.find((item) => item.primary && item.verified) ?? emails.find((item) => item.verified);
  if (!email) {
    throw new VnextError("BAD_REQUEST", "GitHub account has no verified email.");
  }
  return {
    provider: "github",
    providerUserId: String(user.id),
    email: email.email.toLowerCase(),
    emailVerified: true,
    usernameHint: user.login,
  };
}

async function readGoogleProfile(c: AppContext, code: string): Promise<OAuthProfile> {
  const verifierCookie = oauthVerifierCookie("google");
  const codeVerifier = await readOAuthCookie(c, verifierCookie);
  clearCookie(c, verifierCookie);
  if (!codeVerifier) {
    throw new VnextError("BAD_REQUEST", "Invalid OAuth callback.");
  }
  const tokens = await googleClient(c).validateAuthorizationCode(code, codeVerifier);
  const user = await fetchJson<GoogleUser>("https://openidconnect.googleapis.com/v1/userinfo", {
    headers: { authorization: `Bearer ${tokens.accessToken()}` },
  });
  return {
    provider: "google",
    providerUserId: user.sub,
    email: user.email.toLowerCase(),
    emailVerified: user.email_verified,
    usernameHint: user.name || user.email.split("@")[0] || "google",
  };
}

async function resolveOAuthUser(c: AppContext, profile: OAuthProfile) {
  const db = createDb(c.env);
  const [linked] = await db
    .select({ userId: oauthAccounts.userId, status: users.status })
    .from(oauthAccounts)
    .innerJoin(users, eq(users.id, oauthAccounts.userId))
    .where(
      and(
        eq(oauthAccounts.provider, profile.provider),
        eq(oauthAccounts.providerUserId, profile.providerUserId),
      ),
    )
    .limit(1);
  if (linked) {
    if (linked.status !== "active") {
      throw new VnextError("UNAUTHORIZED", "Login required.");
    }
    return linked.userId;
  }

  const now = new Date();
  const [existing] = await db.select().from(users).where(eq(users.email, profile.email)).limit(1);
  if (existing) {
    if (existing.status !== "active") {
      throw new VnextError("UNAUTHORIZED", "Login required.");
    }
    await createOAuthAccount(c, existing.id, profile, now);
    return existing.id;
  }

  const userId = createId("u");
  await db.insert(users).values({
    id: userId,
    username: await createAvailableUsername(c, profile.usernameHint),
    passwordHash: "",
    email: profile.email,
    emailVerifiedAt: now,
    planId: "plan_free",
    plan: "free",
    status: "active",
    cliToken: createCliToken(),
    tokenResetAt: now,
    createdAt: now,
    updatedAt: now,
  });
  await createOAuthAccount(c, userId, profile, now);
  return userId;
}

async function createOAuthAccount(c: AppContext, userId: string, profile: OAuthProfile, now: Date) {
  try {
    await createDb(c.env)
      .insert(oauthAccounts)
      .values({
        id: createId("oauth"),
        userId,
        provider: profile.provider,
        providerUserId: profile.providerUserId,
        email: profile.email,
        emailVerified: profile.emailVerified,
        createdAt: now,
        updatedAt: now,
      });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      return;
    }
    throw error;
  }
}

async function createAvailableUsername(c: AppContext, hint: string) {
  const base = sanitizeUsername(hint);
  const db = createDb(c.env);
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const username = attempt === 0 ? base : `${base}_${createId("u").slice(-4)}`;
    const [existing] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.username, username))
      .limit(1);
    if (!existing) {
      return username;
    }
  }
  return `user_${createId("u").slice(-8)}`;
}

function sanitizeUsername(value: string) {
  const sanitized = value
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 24);
  return sanitized.length >= 3 ? sanitized : `user_${createId("u").slice(-6)}`;
}

async function fetchJson<T>(url: string, init: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  if (!response.ok) {
    throw new VnextError("BAD_REQUEST", "OAuth provider request failed.", {
      status: response.status,
    });
  }
  return response.json<T>();
}

type GitHubUser = {
  id: number;
  login: string;
};

type GitHubEmail = {
  email: string;
  primary: boolean;
  verified: boolean;
};

type GoogleUser = {
  sub: string;
  email: string;
  email_verified: boolean;
  name?: string;
};

export function duplicateIdentityError(existing: UserIdentity, input: UserIdentity): VnextError {
  if (existing.email === input.email) {
    return new VnextError("EMAIL_ALREADY_USED", "Email is already used.");
  }
  return new VnextError("USERNAME_TAKEN", "Username is already taken.");
}

async function sendEmailCode(c: AppContext, email: string, scene: string) {
  const rlCfg = await getRateLimitConfig(c.env.CONFIG);
  await assertRateLimit(
    c,
    `email-minute:${email}:${scene}`,
    rlCfg.emailPerMinute,
    60,
    "EMAIL_RATE_LIMITED_ADDRESS",
  );
  await assertRateLimit(
    c,
    `email-day:${email}:${scene}`,
    rlCfg.emailPerDay,
    24 * 3600,
    "EMAIL_RATE_LIMITED_ADDRESS",
  );
  await assertRateLimit(
    c,
    `email-ip:${clientIp(c)}`,
    rlCfg.emailPerDay,
    3600,
    "EMAIL_RATE_LIMITED_IP",
  );
  const code = generateCode();
  const now = new Date();
  await createDb(c.env)
    .insert(emailCodes)
    .values({
      id: createId("code"),
      email,
      scene,
      codeHash: await sha256Hex(code),
      expiresAt: new Date(now.getTime() + rlCfg.emailValidityMs),
      ip: clientIp(c),
      createdAt: now,
    });

  const locale = c.get("locale");
  const { subject, html } = buildEmailContent(locale, scene, code);
  const { provider, status, errorCode } = await sendEmail({
    env: c.env,
    to: email,
    subject,
    html,
  });

  await createDb(c.env)
    .insert(emailSendLogs)
    .values({
      id: createId("email"),
      email,
      scene,
      ip: clientIp(c),
      provider,
      status,
      errorCode,
      createdAt: now,
    });

  if (status === "failed") {
    throw new VnextError("EMAIL_PROVIDER_FAILED", "Failed to send email. Please try again later.");
  }
}

function generateCode(): string {
  const buf = new Uint8Array(3);
  crypto.getRandomValues(buf);
  return String((((buf[0] << 16) | (buf[1] << 8) | buf[2]) % 900000) + 100000);
}

async function verifyEmailCode(c: AppContext, email: string, scene: string, code: string) {
  const db = createDb(c.env);
  const [row] = await db
    .select()
    .from(emailCodes)
    .where(and(eq(emailCodes.email, email), eq(emailCodes.scene, scene)))
    .orderBy(desc(emailCodes.createdAt))
    .limit(1);
  if (!row || row.consumedAt) {
    throw new VnextError("EMAIL_CODE_INVALID", "Invalid verification code.");
  }
  if (row.expiresAt < new Date()) {
    throw new VnextError("EMAIL_CODE_EXPIRED", "Verification code expired.");
  }
  if (row.codeHash !== (await sha256Hex(code))) {
    throw new VnextError("EMAIL_CODE_INVALID", "Invalid verification code.");
  }
  await db.update(emailCodes).set({ consumedAt: new Date() }).where(eq(emailCodes.id, row.id));
}

async function assertCaptcha(c: AppContext, token: string) {
  if (!token) {
    throw new VnextError("CAPTCHA_REQUIRED", "Captcha required.");
  }
  if (!c.env.TURNSTILE_SECRET_KEY) {
    throw new VnextError("CAPTCHA_INVALID", "Turnstile is not configured.");
  }

  const body = new FormData();
  body.set("secret", c.env.TURNSTILE_SECRET_KEY);
  body.set("response", token);
  body.set("remoteip", clientIp(c));

  const result = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    body,
  });
  const verification = (await result.json()) as { success?: boolean };
  if (!verification.success) {
    throw new VnextError("CAPTCHA_INVALID", "Captcha verification failed.");
  }
}

async function assertHumanCheck(c: AppContext, input: { turnstile_token?: string; pow?: unknown }) {
  if (input.pow) {
    await assertProofOfWork(c, input.pow);
    return;
  }
  if (input.turnstile_token) {
    await assertCaptcha(c, input.turnstile_token);
    return;
  }
  throw new VnextError("CAPTCHA_REQUIRED", "Human verification required.");
}

async function assertProofOfWork(c: AppContext, value: unknown) {
  const parsed = powSolutionSchema.safeParse(value);
  if (!parsed.success) {
    throw new VnextError("CAPTCHA_INVALID", "Proof of work is invalid.");
  }
  const pow = parsed.data;
  if (Date.parse(pow.expires_at) <= Date.now()) {
    throw new VnextError("CAPTCHA_INVALID", "Proof of work expired.");
  }
  const payload = `${pow.challenge_id}.${pow.nonce}.${pow.difficulty}.${pow.expires_at}`;
  const expectedSignature = await hmacSha256Hex(c.env.SESSION_SECRET, payload);
  if (pow.signature !== expectedSignature) {
    throw new VnextError("CAPTCHA_INVALID", "Proof of work signature is invalid.");
  }
  const digest = await sha256Hex(`${pow.nonce}:${pow.answer}`);
  if (!digest.startsWith("0".repeat(pow.difficulty))) {
    throw new VnextError("CAPTCHA_INVALID", "Proof of work answer is invalid.");
  }
}

function createPowNonce() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
