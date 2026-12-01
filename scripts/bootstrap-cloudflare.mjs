#!/usr/bin/env node
/**
 * vnext 自建部署引导脚本。
 *
 * 作用：从 .env.setup 读取配置，调用 wrangler 创建（或复用）Cloudflare 资源，
 * 并把拿到的 ID 回填到 4 个 wrangler.toml 与 .vnext/config.json 中，
 * 省掉手工执行十几条 wrangler create + 逐个复制 ID 的流程。
 *
 * 用法：
 *   cp .env.setup.example .env.setup   # 填好域名
 *   pnpm setup:cf                      # 预演，只打印将要做什么
 *   pnpm setup:cf --apply              # 真正执行创建与回填
 *   pnpm setup:cf --apply --force      # 即使 wrangler.toml 里已有真实 ID 也覆盖
 *
 * 安全：
 *   - 默认 dry-run，不修改任何文件、不调用任何 create 命令。
 *   - 回填前会把原文件备份成 <file>.bak。
 *   - 已存在真实 ID 时默认不覆盖，避免误把已有资源改掉。
 */
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SETUP_FILE = join(ROOT, ".env.setup");

const WRANGLER_FILES = {
  api: "apps/api/wrangler.toml",
  gateway: "apps/gateway/wrangler.toml",
  deployConsumer: "apps/deploy-consumer/wrangler.toml",
  maintenanceConsumer: "apps/maintenance-consumer/wrangler.toml",
};

const QUEUES = [
  "vnext-deploy",
  "vnext-deploy-pro",
  "vnext-deploy-large",
  "vnext-maintenance",
  "vnext-route-maintenance",
  "vnext-asset-maintenance",
  "vnext-stats-ingest",
];

// ---------------------------------------------------------------------------
// CLI 参数
// ---------------------------------------------------------------------------
const argv = process.argv.slice(2);
const hasFlag = (name) => argv.includes(`--${name}`);
const flagValue = (name) => {
  const index = argv.indexOf(`--${name}`);
  return index >= 0 ? argv[index + 1] : undefined;
};

const APPLY = hasFlag("apply");
const FORCE = hasFlag("force");

// ---------------------------------------------------------------------------
// 工具
// ---------------------------------------------------------------------------
function fail(message) {
  console.error(`\n✖ ${message}\n`);
  process.exit(1);
}

function log(message) {
  console.log(message);
}

function debug(message) {
  if (process.env.VNEXT_BOOTSTRAP_DEBUG) {
    console.error(`[debug] ${message}`);
  }
}

function step(message) {
  console.log(`\n▶ ${message}`);
}

function readSetupFile() {
  if (!existsSync(SETUP_FILE)) {
    fail(
      [
        "找不到 .env.setup。",
        "",
        "先执行：cp .env.setup.example .env.setup  然后填上域名等配置。",
        "（.env.setup 已在 .gitignore 中，不会提交到仓库）",
      ].join("\n"),
    );
  }
  const config = {};
  for (const rawLine of readFileSync(SETUP_FILE, "utf8").split("\n")) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    config[key] = value;
  }
  return config;
}

function requireSetup(config, key) {
  const value = config[key];
  if (!value || value.startsWith("<your-")) {
    fail(`.env.setup 里的 ${key} 还没填（或还是占位符）。`);
  }
  return value;
}

/** 优先用本地 node_modules 里的 wrangler，避免额外拉起 pnpm（更稳、更快）。 */
function wranglerCommand() {
  const local = join(ROOT, "node_modules", ".bin", "wrangler");
  if (existsSync(local)) return { command: local, args: [] };
  return { command: "pnpm", args: ["exec", "wrangler"] };
}

function runWrangler(args, { capture = true } = {}) {
  const { command, args: prefix } = wranglerCommand();
  const result = spawnSync(command, [...prefix, ...args], {
    cwd: ROOT,
    encoding: "utf8",
    timeout: 180_000,
    stdio: capture ? ["ignore", "pipe", "pipe"] : "inherit",
  });
  if (result.error) {
    fail(`wrangler ${args.join(" ")} 执行失败：${result.error.message}`);
  }
  if (result.status !== 0) {
    fail(
      [
        `wrangler ${args.join(" ")} 失败（exit ${result.status}）：`,
        (result.stderr || result.stdout || "").trim(),
        "",
        "常见原因：没有登录（pnpm exec wrangler login）、账号没有该产品权限、资源名被占用。",
      ].join("\n"),
    );
  }
  return `${result.stdout ?? ""}`;
}

function checkWranglerLogin() {
  if (!APPLY) {
    log("  (dry-run) 跳过 wrangler whoami 检查");
    return;
  }
  const { command, args: prefix } = wranglerCommand();
  const result = spawnSync(command, [...prefix, "whoami"], {
    cwd: ROOT,
    encoding: "utf8",
    timeout: 60_000,
  });
  if (result.status !== 0) {
    fail("wrangler 未登录。先执行：pnpm exec wrangler login");
  }
}

function readFile(relativePath) {
  const absolutePath = join(ROOT, relativePath);
  if (!existsSync(absolutePath)) {
    fail(`缺少文件：${relativePath}`);
  }
  return readFileSync(absolutePath, "utf8");
}

function writeFileWithBackup(relativePath, content) {
  const absolutePath = join(ROOT, relativePath);
  const backupPath = `${absolutePath}.bak`;
  if (!existsSync(backupPath)) {
    copyFileSync(absolutePath, backupPath);
    log(`  备份 ${relativePath} -> ${relativePath}.bak`);
  }
  writeFileSync(absolutePath, content);
}

/**
 * 在整份文件里替换某个引号内的值。
 * anchor 用于定位到具体的配置块，避免误替换到别的环境或别的 binding。
 */
function replaceValue(content, { anchor, key, value, scope, span }) {
  const escapedKey = escapeRegExp(key);
  const prefix = span ?? sectionSpan(anchor);
  const pattern = new RegExp(`(${prefix}${escapedKey} = ")([^"]*)(")`, "m");
  if (!pattern.test(content)) {
    throw new Error(`${scope}：在锚点 ${anchor} 之后找不到 ${key} = "..."`);
  }
  return content.replace(pattern, (_match, head, _old, tail) => `${head}${value}${tail}`);
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** 读取当前文件里某个 key 的值（支持按 section 锚定）。 */
/** 取第一行（[vars] 这类普通 section 头）。 */
function sectionHead(anchor) {
  // 已经是正则的锚点（如 "^name = \"vnext"）直接使用；普通 section 名按整行匹配。
  return anchor.startsWith("^") ? anchor : `^${escapeRegExp(anchor)}$`;
}

/**
 * 把 section 头转成"可以安全跨越内部 [[...]] 子表头"的正则片段：
 * 只把未转义的 [ 当作 section 结束的边界。
 */
function sectionSpan(anchor) {
  return `${sectionHead(anchor)}(?:(?!\\n[^\\n\\[]*?\\[)[\\s\\S])*?`;
}

function readValue(content, { anchor, key, span }) {
  const prefix = span ?? sectionSpan(anchor);
  const pattern = new RegExp(`${prefix}${escapeRegExp(key)} = "([^"]*)"`, "m");
  return content.match(pattern)?.[1];
}

/**
 * 判断某一行是不是"本 section 之外"的表头。
 * 只把 env.* 表（wrangler 的多环境）当作边界；普通的 [vars]/[triggers] 属于
 * 同一个部署单元，不应截断。
 */
function isSectionBoundary(line) {
  const match = line.match(/^\s*\[([^\[\]]+)\]\s*$/);
  if (!match) return false;
  return /^env\./.test(match[1].trim());
}

function isPlaceholder(value) {
  // 两种占位符都要认：
  //   <your-d1-database-id>      仓库里的初始占位符
  return !value || value.startsWith("<your-");
}

function isUuid(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value ?? "");
}

function isHex32(value) {
  return /^[0-9a-f]{32}$/i.test(value ?? "");
}

/** 决定是复用还是新建。 */
function decide(existing, { env, label }) {
  if (!isPlaceholder(existing) && !FORCE) {
    log(`  ${label}：已有 ID ${existing}，保持不变（要覆盖加 --force）`);
    return { action: "keep", value: existing };
  }
  log(`  ${label}：${isPlaceholder(existing) ? "占位符" : "被 --force 覆盖"}，将创建`);
  return { action: "create" };
}

// ---------------------------------------------------------------------------
// 资源查询与创建
// ---------------------------------------------------------------------------
function listD1() {
  const output = runWrangler(["d1", "list", "--json"]);
  const start = output.indexOf("[");
  const end = output.lastIndexOf("]");
  if (start < 0 || end < 0) return [];
  try {
    return JSON.parse(output.slice(start, end + 1));
  } catch {
    return [];
  }
}

function ensureD1({ name, label }) {
  const existing = listD1().find((item) => item.name === name);
  if (existing) {
    log(`  ${label}：D1 ${name} 已存在（${existing.uuid}），复用`);
    return existing.uuid;
  }
  if (!APPLY) {
    log(`  ${label}：(dry-run) 将创建 D1 ${name}`);
    return null;
  }
  const output = runWrangler(["d1", "create", name]);
  const uuid =
    output.match(/"database_id":\s*"([0-9a-f-]{36})"/i)?.[1] ??
    output.match(/\b([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\b/i)?.[1];
  if (!uuid) {
    fail(`创建 D1 ${name} 成功但没能解析出 database_id，请手动检查输出：\n${output}`);
  }
  log(`  ${label}：已创建 D1 ${name} -> ${uuid}`);
  return uuid;
}

function ensureKv({ name, label }) {
  const output = runWrangler(["kv", "namespace", "list"]);
  const line = output
    .split("\n")
    .find((item) => new RegExp(`\\b${escapeRegExp(name)}\\b`).test(item));
  const existingId = line?.match(/\b([0-9a-f]{32})\b/i)?.[1];
  if (existingId) {
    log(`  ${label}：KV ${name} 已存在（${existingId}），复用`);
    return existingId;
  }
  if (!APPLY) {
    log(`  ${label}：(dry-run) 将创建 KV namespace ${name}`);
    return null;
  }
  const created = runWrangler(["kv", "namespace", "create", name]);
  const id = created.match(/\b([0-9a-f]{32})\b/i)?.[1];
  if (!id) {
    fail(`创建 KV ${name} 成功但没能解析出 id，请手动检查输出：\n${created}`);
  }
  log(`  ${label}：已创建 KV ${name} -> ${id}`);
  return id;
}

function ensureR2({ name, label }) {
  const output = runWrangler(["r2", "bucket", "list"]);
  const exists = output
    .split("\n")
    .some((item) => new RegExp(`^\\s*name:\\s*${escapeRegExp(name)}\\s*$`).test(item));
  if (exists) {
    log(`  ${label}：R2 ${name} 已存在，复用`);
    return;
  }
  if (!APPLY) {
    log(`  ${label}：(dry-run) 将创建 R2 bucket ${name}`);
    return;
  }
  runWrangler(["r2", "bucket", "create", name], { capture: true });
  log(`  ${label}：已创建 R2 ${name}`);
}

function ensureQueues({ suffix, label }) {
  const output = runWrangler(["queues", "list"]);
  for (const base of QUEUES) {
    const name = suffix ? `${base}-${suffix}` : base;
    const exists = output
      .split("\n")
      .some((item) => new RegExp(`\\b${escapeRegExp(name)}\\b`).test(item));
    if (exists) {
      log(`  ${label}：Queue ${name} 已存在，复用`);
      continue;
    }
    if (!APPLY) {
      log(`  ${label}：(dry-run) 将创建 Queue ${name}`);
      continue;
    }
    runWrangler(["queues", "create", name]);
    log(`  ${label}：已创建 Queue ${name}`);
  }
}

/**
 * 把一组资源 ID 填入某个 section。
 * - 占位符会被替换；
 * - 已经是真实 ID 的保持不动（除非 --force）；
 * - 传入 { name } 时用于“约定名占位”：只在仍是占位符时写入。
 */
function fillBlock(content, { path, block, fillVars, accountId, zoneId }) {
  if (process.env.VNEXT_BOOTSTRAP_DEBUG) {
    console.error(`[debug] fillBlock path=${path} block=${block.label} fillVars=${fillVars}`);
  }
  const { sectionAnchor, varsAnchor, d1, routesKv, configKv } = block;

  const fillId = (chunk, current, desired) => {
    if (!isPlaceholder(current)) {
      if (desired.id && current !== desired.id && FORCE) {
        return desired.id;
      }
      if (desired.id) {
        log(`  ${path} [${block.label}]：已有 ID ${current}，保持不变（要覆盖加 --force）`);
      }
      return current;
    }
    if (!desired.id && !desired.name) return current;
    return desired.id ?? `<${desired.name}>`;
  };

  const replaceFirstIdAfter = (chunk, binding, desired) => {
    const bindingIndex = chunk.indexOf(`binding = "${binding}"`);
    if (bindingIndex < 0) fail(`${path} [${block.label}]：找不到 binding = "${binding}"。`);
    const idMatch = chunk.slice(bindingIndex).match(/\nid = "([^"]*)"/);
    if (!idMatch) fail(`${path} [${block.label}]：binding = "${binding}" 后没有 id 字段。`);
    const next = fillId(chunk, idMatch[1], desired);
    const offset = bindingIndex + idMatch.index + '\nid = "'.length;
    return `${chunk.slice(0, offset)}${next}${chunk.slice(offset + idMatch[1].length)}`;
  };

  // 只看本 section 的片段：从 section 头到下一个未转义的 [...] 表头或文件结尾。
  // 多行模式下 search() 返回的不是真实下标，这里改用 match().index，
  // 否则 section 切片会错位，导致 vars 等子段定位失败。
  const headPattern = new RegExp(sectionHead(sectionAnchor), "m");
  const sectionMatch = content.match(headPattern)?.index ?? -1;
  if (sectionMatch < 0) {
    // 该文件没有这个 section（例如 gateway 没有 d1_databases），直接返回
    return content;
  }
  // 按行扫描，找到本 section 之后的第一个"单方括号"表头（[[...]] 不算边界）
  // 注意：String.prototype.search 在多行模式下会因 lastIndex/换行产生偏差，
  // 这里统一用 match().index，按行累加偏移，避免歧义。
  let sectionEnd = content.length;
  {
    const lines = content.slice(sectionMatch).split("\n");
    let offset = sectionMatch;
    for (let index = 0; index < lines.length; index += 1) {
      const line = lines[index];
      if (index > 0 && isSectionBoundary(line)) {
        sectionEnd = offset;
        break;
      }
      offset += line.length + 1;
    }
  }
  debug(`section range ${sectionMatch}..${sectionEnd} (len ${sectionEnd - sectionMatch})`);
  let section = content.slice(sectionMatch, sectionEnd);

  const hasD1 = section.includes("database_id");
  if (hasD1 && d1) {
    // 本 section 第一条 database_id
    const d1Index = section.indexOf("database_id");
    const idMatch = section.slice(d1Index).match(/database_id = "([^"]*)"/);
    if (!idMatch) fail(`${path} [${block.label}]：database_id 格式无法解析。`);
    const next = fillId(section, idMatch[1], d1);
    if (next !== idMatch[1]) {
      const offset = d1Index + idMatch.index + 'database_id = "'.length;
      section = `${section.slice(0, offset)}${next}${section.slice(offset + idMatch[1].length)}`;
    }
  }

  if (section.includes('binding = "ROUTES"') && routesKv) {
    section = replaceFirstIdAfter(section, "ROUTES", routesKv);
  }
  if (section.includes('binding = "CONFIG"') && configKv) {
    section = replaceFirstIdAfter(section, "CONFIG", configKv);
  }

  let nextContent = `${content.slice(0, sectionMatch)}${section}${content.slice(sectionEnd)}`;

  if (fillVars) {
    // vars 子段（[vars]）单独处理：直接在整份文件里
    // 定位子段表头，再按行切出它的正文，避免和 section 边界计算耦合。
    nextContent = fillVarsValues(nextContent, { path, header: varsAnchor, accountId, zoneId });
  }

  return nextContent;
}

/**
 * 在整份 wrangler.toml 中定位某个 vars 子段并填账号 ID / Zone ID。
 * 只替换仍是占位符的值；子段不存在时静默跳过。
 */
function fillVarsValues(content, { path, header, accountId, zoneId }) {
  const lines = content.split("\n");
  let offset = 0;
  let bodyStart = -1;
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (line.trim() === header && bodyStart < 0) {
      bodyStart = offset + line.length + 1;
    } else if (bodyStart >= 0 && /^\s*\[/.test(line)) {
      return applyVars(bodyStart, offset);
    }
    offset += line.length + 1;
  }
  if (bodyStart < 0) {
    debug(`文件里没有 ${header} 子段，跳过`);
    return content;
  }
  return applyVars(bodyStart, content.length);

  function applyVars(start, end) {
    let body = content.slice(start, end);
    const fillVar = (key, value) => {
      const pattern = new RegExp(`^(\\s*${escapeRegExp(key)} = ")([^"]*)(")`, "m");
      const match = body.match(pattern);
      if (!match || !isPlaceholder(match[2])) {
        debug(`${path}: ${key} 已是真实值或不存在，跳过`);
        return;
      }
      body = body.replace(pattern, `$1${value}$3`);
      debug(`${path}: 已写入 ${key}`);
    };
    fillVar("R2_ACCOUNT_ID", accountId);
    fillVar("CF_ZONE_ID", zoneId);
    return `${content.slice(0, start)}${body}${content.slice(end)}`;
  }
}

// ---------------------------------------------------------------------------
// 主流程
// ---------------------------------------------------------------------------
async function main() {
  const setup = readSetupFile();

  const domain = requireSetup(setup, "VNEXT_DOMAIN");
  const apiDomain = requireSetup(setup, "VNEXT_API_DOMAIN");
  const gatewayDomain = requireSetup(setup, "VNEXT_GATEWAY_DOMAIN");
  const webOrigin = requireSetup(setup, "VNEXT_WEB_ORIGIN");
  const adminOrigin = requireSetup(setup, "VNEXT_ADMIN_ORIGIN");
  const zoneId = requireSetup(setup, "CF_ZONE_ID");
  const accountId = requireSetup(setup, "CF_ACCOUNT_ID");

  if (!isHex32(zoneId)) {
    fail(`CF_ZONE_ID 格式不对（应为 32 位十六进制），收到：${zoneId}`);
  }
  if (!isHex32(accountId)) {
    fail(`CF_ACCOUNT_ID 格式不对（应为 32 位十六进制），收到：${accountId}`);
  }

  log("=".repeat(70));
  log(`vnext 自建部署引导${APPLY ? "" : "（dry-run，不会改动任何东西）"}`);
  log("=".repeat(70));
  log(`主域名     : ${domain}`);
  log(`API 域名   : ${apiDomain}`);
  log(`网关域名   : ${gatewayDomain} + *.${gatewayDomain}`);
  log(`Web        : ${webOrigin}`);
  log(`Admin      : ${adminOrigin}`);

  step("检查 wrangler 登录状态");
  checkWranglerLogin();

  step("准备 Cloudflare 资源");
  const d1Id = ensureD1({ name: "vnext-db", label: "D1" });
  const routesKvId = ensureKv({ name: "vnext-routes", label: "KV ROUTES" });
  const configKvId = ensureKv({ name: "vnext-config", label: "KV CONFIG" });
  ensureR2({ name: "vnext-temp", label: "R2 TEMP" });
  ensureR2({ name: "vnext-assets", label: "R2 ASSETS" });
  ensureQueues({ suffix: "", label: "Queues" });

  if (!APPLY) {
    log("\n(dry-run) 资源准备完成预演。加 --apply 真正执行。");
    log("提示：--apply 成功后脚本会把 ID 回填到 4 个 wrangler.toml。");
    return;
  }

  if (!d1Id || !routesKvId || !configKvId) {
    fail("未能拿到全部资源 ID，回填中止。");
  }

  step("回填资源 ID 到 wrangler.toml");

  const block = {
    label: "production",
    sectionAnchor: '^name = "vnext',
    varsAnchor: "[vars]",
    d1: { id: d1Id },
    routesKv: { id: routesKvId },
    configKv: { id: configKvId },
  };

  const apiPath = WRANGLER_FILES.api;
  let apiContent = readFile(apiPath);
  const beforeApi = apiContent;
  apiContent = fillBlock(apiContent, {
    path: apiPath,
    block,
    fillVars: true,
    accountId,
    zoneId,
  });

  if (apiContent !== beforeApi) {
    writeFileWithBackup(apiPath, apiContent);
    log(`  ✔ ${apiPath}`);
  } else {
    log(`  = ${apiPath}（无需改动）`);
  }

  for (const path of [
    WRANGLER_FILES.gateway,
    WRANGLER_FILES.deployConsumer,
    WRANGLER_FILES.maintenanceConsumer,
  ]) {
    let content = readFile(path);
    const before = content;
    content = fillBlock(content, { path, block, fillVars: false, accountId, zoneId });
    if (content !== before) {
      writeFileWithBackup(path, content);
      log(`  ✔ ${path}`);
    } else {
      log(`  = ${path}（无需改动）`);
    }
  }

  step("下一步");
  log("  1) 检查域名与 vars 是否需要按你的 Zone 调整（README「替换占位符」一节）");
  log("  2) 建表：pnpm --filter @vnext/api db:migrate:prod");
  log("  3) 配置 secrets（见 README 第 4 步）");
  log("  4) 创建管理员账号（见 README 第 5 步）");
  log("  5) 部署：pnpm deploy:api && pnpm deploy:gateway && ...");
  log("  6) 自检：pnpm check:cf");
}

main().catch((error) => {
  fail(error?.stack ?? String(error));
});
