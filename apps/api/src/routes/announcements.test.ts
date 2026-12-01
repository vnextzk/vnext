import assert from "node:assert/strict";
import { Hono } from "hono";
import { requestContext } from "../lib/http.js";
import type { Env, Variables } from "../types.js";
import { announcementRoutes } from "./announcements.js";

function createD1(rows: Array<Record<string, unknown>> = []) {
  return {
    prepare() {
      return {
        bind() {
          return this;
        },
        async all() {
          return { results: [] };
        },
        async raw() {
          return rows.map((row) => Object.values(row));
        },
      };
    },
  } as unknown as D1Database;
}

const app = new Hono<{ Bindings: Env; Variables: Variables }>();
app.use("*", requestContext);
app.route("/api/announcements", announcementRoutes);

const response = await app.request(
  "/api/announcements/active?locale=zh-CN",
  {},
  { DB: createD1(), SESSION_SECRET: "test-secret" } as Env,
);
const body = (await response.json()) as {
  ok: boolean;
  data?: { announcement: null; announcements: [] };
  error?: { code: string };
};

assert.equal(response.status, 200);
assert.equal(body.ok, true);
assert.deepEqual(body.data, { announcement: null, announcements: [] });

const activeRow = {
  id: "ann_1",
  title: JSON.stringify({ "zh-CN": "中文标题", en: "English title" }),
  content: JSON.stringify({ "zh-CN": "中文内容", en: "English content" }),
  level: "warning",
  status: "published",
  publishedAt: 1750000000000,
  createdByAdminUserId: null,
  createdAt: 1750000000000,
  updatedAt: 1750000000000,
};

const localizedResponse = await app.request(
  "/api/announcements/active?locale=zh-CN",
  {},
  { DB: createD1([activeRow]), SESSION_SECRET: "test-secret" } as Env,
);
const localizedBody = (await localizedResponse.json()) as {
  ok: boolean;
  data?: {
    announcement: {
      id: string;
      title: string;
      content: string;
      level: string;
      published_at: string;
    } | null;
    announcements: Array<{
      id: string;
      title: string;
      content: string;
      level: string;
      published_at: string;
    }>;
  };
};

assert.equal(localizedResponse.status, 200);
assert.equal(localizedBody.ok, true);
assert.equal(localizedBody.data?.announcement?.title, "中文标题");
assert.equal(localizedBody.data?.announcement?.content, "中文内容");
assert.equal(localizedBody.data?.announcements[0]?.title, "中文标题");
assert.equal(localizedBody.data?.announcements[0]?.content, "中文内容");

console.log("announcements anonymous active ok");
