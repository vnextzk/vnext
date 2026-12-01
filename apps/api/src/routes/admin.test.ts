import assert from "node:assert/strict";
import { Hono } from "hono";
import { requestContext } from "../lib/http.js";
import { hmacSha256Hex, sha256Hex } from "../lib/crypto.js";
import type { Env, Variables } from "../types.js";
import { adminRoutes } from "./admin.js";

type QueryMode = "all" | "raw" | "run" | "get";

function createAdminCookie(secret: string, token: string) {
  return hmacSha256Hex(secret, token).then((signature) => `v1.${token}.${signature}`);
}

function createD1({
  adminSessionRow,
  aiModelRow,
}: {
  adminSessionRow: {
    id: string;
    adminUserId: string;
    sessionHash: string;
    expiresAt: Date;
    revokedAt: Date | null;
    createdAt: Date;
    lastSeenAt: Date | null;
  };
  aiModelRow: Record<string, unknown>;
}) {
  return {
    prepare(sql: string) {
      const normalized = sql.toLowerCase();
      return {
        bind() {
          return {
            async all() {
              if (normalized.includes("from \"admin_sessions\"")) {
                return {
                  results: [
                    {
                      id: "adm_1",
                      username: "admin",
                      status: "active",
                      sessionId: adminSessionRow.id,
                    },
                  ],
                };
              }
              if (normalized.includes("from \"ai_models\"")) {
                return { results: [aiModelRow] };
              }
              return { results: [] };
            },
            async raw() {
              if (normalized.includes("from \"admin_sessions\"")) {
                return [[
                  "adm_1",
                  "admin",
                  "active",
                  adminSessionRow.id,
                ]];
              }
              if (normalized.includes("from \"ai_models\"")) {
                return [
                  [
                    aiModelRow.id,
                    aiModelRow.provider,
                    aiModelRow.name,
                    aiModelRow.baseUrl,
                    aiModelRow.apiKey,
                    aiModelRow.model,
                    aiModelRow.enabled ? 1 : 0,
                    aiModelRow.createdAt instanceof Date
                      ? aiModelRow.createdAt.getTime()
                      : aiModelRow.createdAt,
                    aiModelRow.updatedAt instanceof Date
                      ? aiModelRow.updatedAt.getTime()
                      : aiModelRow.updatedAt,
                  ],
                ];
              }
              return [];
            },
            async get() {
              const all = await this.all();
              return all.results[0];
            },
            async run() {
              return { success: true };
            },
          };
        },
      };
    },
  } as unknown as D1Database;
}

const app = new Hono<{ Bindings: Env; Variables: Variables }>();
app.use("*", requestContext);
app.route("/api/admin", adminRoutes);

const sessionToken = "adm_session_token";
const sessionSecret = "test-secret";

const adminSessionRow = {
  id: "asess_1",
  adminUserId: "adm_1",
  sessionHash: await sha256Hex(sessionToken),
  expiresAt: new Date("2030-01-01T00:00:00.000Z"),
  revokedAt: null,
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
  lastSeenAt: new Date("2026-01-01T00:00:00.000Z"),
};

const aiModelRow = {
  id: "aim_1",
  provider: "openai",
  name: "OpenAI",
  baseUrl: "https://api.openai.com/v1",
  apiKey: "test-key",
  model: "gpt-4.1-mini",
  enabled: true,
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
  updatedAt: new Date("2026-01-01T00:00:00.000Z"),
};

const originalFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === "string" ? input : input.toString();
  if (url.includes("/chat/completions")) {
    return new Response(
      JSON.stringify({
        choices: [
          {
            message: {
              content: JSON.stringify({
                "zh-CN": {
                  title_template: "中文标题",
                  content_template: "中文内容",
                },
                en: {
                  title_template: "English title",
                  content_template: "English content",
                },
                "zh-TW": {
                  title_template: "繁體標題",
                  content_template: "繁體內容",
                },
                ja: {
                  title_template: "日本語タイトル",
                  content_template: "日本語本文",
                },
                ko: {
                  title_template: "한국어 제목",
                  content_template: "한국어 본문",
                },
              }),
            },
          },
        ],
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  }
  return originalFetch(input, init);
}) as typeof fetch;

const adminCookie = await createAdminCookie(sessionSecret, sessionToken);

const response = await app.request(
  "/api/admin/announcements/localize",
  {
    method: "POST",
    headers: {
      cookie: `vnext_admin_session=${encodeURIComponent(adminCookie)}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      source_title: "中文标题",
      source_content: "中文内容",
    }),
  },
  {
    DB: createD1({
      adminSessionRow,
      aiModelRow,
    }),
    CONFIG: {
      async get() {
        return null;
      },
      async put() {},
    } as unknown as KVNamespace,
    SESSION_SECRET: sessionSecret,
  } as Env,
);

const body = (await response.json()) as {
  ok: boolean;
  data?: {
    items: {
      title: Record<string, string>;
      content: Record<string, string>;
    };
  };
};

assert.equal(response.status, 200);
assert.equal(body.ok, true);
assert.equal(body.data?.items.title.en, "English title");
assert.equal(body.data?.items.content.ja, "日本語本文");

console.log("admin announcement localization ok");
