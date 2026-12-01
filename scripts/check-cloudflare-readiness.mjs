import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

const commandTimeoutMs = 30_000;

const requiredFiles = [
  "apps/api/wrangler.toml",
  "apps/gateway/wrangler.toml",
  "apps/deploy-consumer/wrangler.toml",
  "apps/maintenance-consumer/wrangler.toml",
  "apps/api/migrations/0000_nostalgic_chimera.sql",
];

for (const file of requiredFiles) {
  readFileSync(file, "utf8");
}

const wrangler = spawnSync("pnpm", ["exec", "wrangler", "whoami"], {
  encoding: "utf8",
  timeout: commandTimeoutMs,
});

if (wrangler.status !== 0) {
  if (wrangler.error) {
    console.error(`Wrangler command failed: ${wrangler.error.message}`);
  }
  console.error("Wrangler is not logged in. Run: pnpm exec wrangler login");
  process.exit(1);
}

function runWrangler(args) {
  const result = spawnSync("pnpm", ["exec", "wrangler", ...args], {
    encoding: "utf8",
    timeout: commandTimeoutMs,
  });
  if (result.status !== 0) {
    console.error(`Wrangler command failed: wrangler ${args.join(" ")}`);
    if (result.error) {
      console.error(result.error.message);
    }
    console.error(result.stderr || result.stdout);
    process.exit(1);
  }
  return result.stdout;
}

const apiConfig = readFileSync("apps/api/wrangler.toml", "utf8");
const requiredSnippets = [
  'database_name = "vnext-db"',
  'bucket_name = "vnext-temp"',
  'bucket_name = "vnext-assets"',
  'queue = "vnext-deploy"',
  'queue = "vnext-maintenance"',
  'binding = "ROUTES"',
  'binding = "CONFIG"',
];

for (const snippet of requiredSnippets) {
  if (!apiConfig.includes(snippet)) {
    console.error(`Missing API wrangler config snippet: ${snippet}`);
    process.exit(1);
  }
}

// 资源 ID 从 wrangler.toml 读，避免仓库里硬编码某一账号的 ID。
// 开源版默认是 <your-...> 占位符，未替换时直接失败并提示。
function readConfigValue(pattern, label) {
  const match = apiConfig.match(pattern);
  const value = match?.[1]?.trim();
  if (!value || value.startsWith("<your-")) {
    console.error(
      `apps/api/wrangler.toml 里的 ${label} 还是占位符，请先填写你自己的 Cloudflare 资源 ID。`,
    );
    process.exit(1);
  }
  return value;
}

const d1Id = readConfigValue(/^database_id = "([^"]+)"/m, "DB.database_id");
const routesKvId = readConfigValue(
  /binding = "ROUTES"\nid = "([^"]+)"/,
  "KV ROUTES.id",
);
const configKvId = readConfigValue(
  /binding = "CONFIG"\nid = "([^"]+)"/,
  "KV CONFIG.id",
);

const d1List = runWrangler(["d1", "list"]);
for (const expected of ["vnext-db", d1Id]) {
  if (!d1List.includes(expected)) {
    console.error(`Missing D1 resource: ${expected}`);
    process.exit(1);
  }
}

const r2List = runWrangler(["r2", "bucket", "list"]);
for (const expected of ["vnext-temp", "vnext-assets"]) {
  if (!r2List.includes(expected)) {
    console.error(`Missing R2 bucket: ${expected}`);
    process.exit(1);
  }
}

const kvList = runWrangler(["kv", "namespace", "list"]);
for (const expected of ["vnext-routes", routesKvId, "vnext-config", configKvId]) {
  if (!kvList.includes(expected)) {
    console.error(`Missing KV namespace: ${expected}`);
    process.exit(1);
  }
}

const queueList = runWrangler(["queues", "list"]);
for (const expected of ["vnext-deploy", "vnext-maintenance"]) {
  if (!queueList.includes(expected)) {
    console.error(`Missing Queue: ${expected}`);
    process.exit(1);
  }
}

console.log("Cloudflare readiness check passed.");
