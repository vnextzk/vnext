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
  'id = "edb225d2a710443cb6aea8abfb75fd4d"',
  'id = "b4999e861261466db5333c66cfb7cb55"',
];

for (const snippet of requiredSnippets) {
  if (!apiConfig.includes(snippet)) {
    console.error(`Missing API wrangler config snippet: ${snippet}`);
    process.exit(1);
  }
}

const d1List = runWrangler(["d1", "list"]);
for (const expected of ["vnext-db", "38a82388-3f18-44ef-872a-80110b321535"]) {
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
for (const expected of [
  "vnext-routes",
  "edb225d2a710443cb6aea8abfb75fd4d",
  "vnext-config",
  "b4999e861261466db5333c66cfb7cb55",
]) {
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
