import assert from "node:assert/strict";
import { Hono } from "hono";
import { requestContext } from "../lib/http.js";
import type { Env, Variables } from "../types.js";
import { statusRoutes } from "./status.js";

function createConfigKv(values: Record<string, unknown>) {
  return {
    async get(key: string, type?: "json") {
      const value = values[key];
      if (type === "json") return value ?? null;
      return typeof value === "string" ? value : value == null ? null : JSON.stringify(value);
    },
  } as unknown as KVNamespace;
}

const app = new Hono<{ Bindings: Env; Variables: Variables }>();
app.use("*", requestContext);
app.route("/api", statusRoutes);

const response = await app.request(
  "/api/community-entry",
  {},
  {
    CONFIG: createConfigKv({
      "web.discord_invite": { url: "https://discord.gg/vnext" },
      "web.qq_group": { url: "https://qm.qq.com/q/vnext" },
    }),
  } as Env,
);

const body = (await response.json()) as {
  ok: true;
  data: {
    discord_invite_url: string | null;
    qq_group_url: string | null;
  };
};

assert.equal(response.status, 200);
assert.equal(body.ok, true);
assert.equal(body.data.discord_invite_url, "https://discord.gg/vnext");
assert.equal(body.data.qq_group_url, "https://qm.qq.com/q/vnext");

console.log("status community entry ok");
