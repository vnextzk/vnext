#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { homedir, platform } from "node:os";
import { basename, dirname, extname, join, relative, resolve, sep } from "node:path";
import { zipSync } from "fflate";

type GlobalConfig = {
  token?: string;
  api_base_url?: string;
  web_origin?: string;
  user?: { id: string; username: string; email: string; plan: string };
};

type ProjectConfig = {
  project_id: string;
  project_name: string;
  output_dir?: string;
  build_command?: string;
  url?: string;
};

type ApiEnvelope<T> =
  | { ok: true; data: T; request_id: string }
  | {
      ok: false;
      error: { code: string; message: string; details?: Record<string, unknown> };
      request_id: string;
    };

type CliOptions = {
  command: string;
  args: string[];
  flags: Record<string, string | boolean>;
};

const DEFAULT_API_BASE_URL = "https://api.vnext.cc";
const DEFAULT_WEB_ORIGIN = "https://vnext.cc";
const CANDIDATE_DIRS = ["dist", "build", "out", ".output/public"];
const PROJECT_CONFIG_FILE = join(".vnext", "config.json");
const GLOBAL_CONFIG_FILE = join(homedir(), ".vnext", "config.json");
const CLI_VERSION = "0.1.3";
const FINAL_FAILURE_STATUSES = new Set([
  "failed",
  "route_check_failed",
  "deploy_failed",
  "validation_failed",
]);

async function main() {
  const cli = parseArgs(process.argv.slice(2));
  switch (cli.command) {
    case "login":
      await loginCommand(cli);
      return;
    case "logout":
      await logoutCommand();
      return;
    case "whoami":
      await whoamiCommand();
      return;
    case "deploy":
      await deployCommand(cli);
      return;
    case "link":
      await linkCommand(cli);
      return;
    case "projects":
      await projectsCommand(cli);
      return;
    case "status":
      await statusCommand(cli);
      return;
    case "open":
      await openCommand(cli);
      return;
    case "help":
    case "--help":
    case "-h":
      printHelp();
      return;
    case "--version":
    case "-v":
      console.log(CLI_VERSION);
      return;
    default:
      throw new CliError(`Unknown command: ${cli.command || "(empty)"}`, 1);
  }
}

async function loginCommand(cli: CliOptions) {
  const auth = await api<{
    device_code: string;
    user_code: string;
    verification_uri_complete: string;
    expires_in: number;
    interval: number;
  }>("/api/cli/device-authorizations", {
    method: "POST",
    body: { client_name: "vnext CLI" },
  });

  console.log("Open this URL in your browser to authorize vnext CLI:");
  console.log(auth.verification_uri_complete);
  console.log("");
  console.log(`Code: ${auth.user_code}`);
  console.log("Waiting for authorization...");

  if (!cli.flags["no-open"]) {
    openUrl(auth.verification_uri_complete);
  }

  const deadline = Date.now() + auth.expires_in * 1000;
  let intervalMs = Math.max(1, auth.interval) * 1000;
  while (Date.now() < deadline) {
    await sleep(intervalMs);
    try {
      const result = await api<{
        token: string;
        user: { id: string; username: string; email: string; plan: string };
      }>("/api/cli/device-authorizations/token", {
        method: "POST",
        body: { device_code: auth.device_code },
      });
      await writeGlobalConfig({
        ...(await readGlobalConfig()),
        token: result.token,
        api_base_url: getApiBaseUrl(await readGlobalConfig()),
        web_origin: getWebOrigin(await readGlobalConfig()),
        user: result.user,
      });
      console.log(`Logged in as ${result.user.username}`);
      return;
    } catch (error) {
      if (error instanceof CliError && error.details?.code === "AUTHORIZATION_PENDING") {
        intervalMs = Math.max(intervalMs, Number(error.details.interval ?? auth.interval) * 1000);
        continue;
      }
      throw error;
    }
  }
  throw new CliError("Login timed out. Run vnext login again.", 1);
}

async function logoutCommand() {
  const config = await readGlobalConfig();
  if (!config.token) {
    console.log("Already logged out.");
    return;
  }
  const { token: _token, user: _user, ...rest } = config;
  await writeGlobalConfig(rest);
  console.log("Logged out.");
}

async function whoamiCommand() {
  const token = await requireToken();
  const user = await api<{
    id: string;
    username: string;
    email: string;
    plan: string;
  }>("/api/account/me", { method: "GET", token });
  console.log(`${user.username} <${user.email}>`);
  console.log(`Plan: ${user.plan}`);
}

async function deployCommand(cli: CliOptions) {
  const token = await requireToken();
  const artifact = await resolveArtifact(cli);
  const project = await ensureProject(cli, token, artifact.defaultOutputDir);
  console.log(`Project: ${project.project_name} (${project.project_id})`);
  console.log(`Artifact: ${artifact.displayPath} · ${formatBytes(artifact.bytes.byteLength)}`);

  const created = await api<{
    deployment_id: string;
    upload: {
      upload_url: string;
      upload_headers?: Record<string, string>;
    };
  }>(`/api/projects/${project.project_id}/deployments`, {
    method: "POST",
    token,
    body: {
      source: deploySource(),
      artifact_type: artifact.type,
      filename: artifact.filename,
      file_size: artifact.bytes.byteLength,
      sha256: createHash("sha256").update(artifact.bytes).digest("hex"),
    },
  });

  await uploadArtifact(created.upload.upload_url, created.upload.upload_headers, artifact.bytes);
  await api<{ status: string }>(`/api/deployments/${created.deployment_id}/complete-upload`, {
    method: "POST",
    token,
    body: {},
  });
  console.log("Deployment queued. Waiting for result...");

  const deployment = await waitForDeployment(token, created.deployment_id);
  const config = { ...project, url: deployment.url ?? project.url };
  await writeProjectConfig(config);
  writeAgentsHint(config);

  console.log("");
  console.log("vnext deployment complete");
  console.log(`URL: ${deployment.url}`);
  console.log(
    `Dashboard: ${getWebOrigin(await readGlobalConfig())}/projects/${project.project_id}`,
  );
}

function deploySource() {
  return process.env.VNEXT_DEPLOY_SOURCE === "agent_cli" ? "agent_cli" : "cli";
}

async function linkCommand(cli: CliOptions) {
  const token = await requireToken();
  const projectId = stringFlag(cli, "project-id") ?? cli.args[0];
  if (!projectId) {
    const projects = await listProjects(token);
    if (projects.length === 0) {
      throw new CliError("No projects found. Run vnext deploy to create one.", 1);
    }
    if (projects.length === 1) {
      await writeProjectConfig({
        project_id: projects[0].id,
        project_name: projects[0].name,
        output_dir: detectOutputDir() ?? "dist",
        url: projects[0].url,
      });
      console.log(`Linked ${projects[0].name} (${projects[0].id})`);
      return;
    }
    console.log("Choose a project and run: vnext link --project-id <id>");
    printProjects(projects);
    return;
  }

  const project = await api<{
    id: string;
    name: string;
    url: string;
  }>(`/api/projects/${projectId}`, { method: "GET", token });
  await writeProjectConfig({
    project_id: project.id,
    project_name: project.name,
    output_dir: detectOutputDir() ?? "dist",
    url: project.url,
  });
  console.log(`Linked ${project.name} (${project.id})`);
}

async function projectsCommand(cli: CliOptions) {
  const projects = await listProjects(await requireToken());
  if (cli.flags.json) {
    console.log(JSON.stringify({ items: projects }));
    return;
  }
  printProjects(projects);
}

async function statusCommand(cli: CliOptions) {
  const token = await requireToken();
  const project = await requireProjectConfig();
  const data = await api<{
    id: string;
    name: string;
    url: string;
    status: string;
    route_status: string;
    current_deployment_id: string | null;
  }>(`/api/projects/${project.project_id}`, { method: "GET", token });

  let deployment: Record<string, unknown> | null = null;
  if (data.current_deployment_id) {
    deployment = await api<Record<string, unknown>>(
      `/api/deployments/${data.current_deployment_id}`,
      {
        method: "GET",
        token,
      },
    );
  }

  if (cli.flags.json) {
    console.log(JSON.stringify({ project: data, deployment }));
    return;
  }
  console.log(`Project: ${data.name} (${data.id})`);
  console.log(`Status: ${data.status}`);
  console.log(`Route: ${data.route_status}`);
  if (deployment) {
    console.log(`Deployment: ${deployment.status}`);
  }
  console.log(`URL: ${data.url}`);
}

async function openCommand(cli: CliOptions) {
  const token = await requireToken();
  const project = await requireProjectConfig();
  const target = cli.flags.dashboard
    ? `${getWebOrigin(await readGlobalConfig())}/projects/${project.project_id}`
    : (
        await api<{ url: string }>(`/api/projects/${project.project_id}`, {
          method: "GET",
          token,
        })
      ).url;
  console.log(target);
  openUrl(target);
}

async function ensureProject(
  cli: CliOptions,
  token: string,
  outputDir: string | undefined,
): Promise<ProjectConfig> {
  const linked = await readProjectConfigIfExists();
  if (linked?.project_id) {
    return linked;
  }

  const name = normalizeProjectName(
    stringFlag(cli, "name") ?? readPackageName() ?? basename(process.cwd()),
  );
  const created = await api<{
    project_id: string;
    name: string;
    url: string;
  }>("/api/projects", {
    method: "POST",
    token,
    body: { name },
  });
  const project = {
    project_id: created.project_id,
    project_name: created.name,
    output_dir: outputDir ?? detectOutputDir() ?? "dist",
    url: created.url,
  };
  await writeProjectConfig(project);
  return project;
}

async function resolveArtifact(cli: CliOptions) {
  const explicitPath = cli.args[0] ?? stringFlag(cli, "path") ?? stringFlag(cli, "dir");
  if (!explicitPath && !detectOutputDir() && !cli.flags["no-build"]) {
    maybeRunBuild();
  }

  const targetPath = resolve(
    explicitPath ?? (await readProjectConfigIfExists())?.output_dir ?? detectOutputDir() ?? ".",
  );
  if (!existsSync(targetPath)) {
    throw new CliError(`Deploy path not found: ${targetPath}`, 1);
  }

  const stat = statSync(targetPath);
  if (stat.isFile()) {
    const ext = extname(targetPath).toLowerCase();
    if (ext === ".html") {
      return {
        type: "html" as const,
        filename: basename(targetPath),
        bytes: readFileSync(targetPath),
        displayPath: relative(process.cwd(), targetPath) || basename(targetPath),
        defaultOutputDir: undefined,
      };
    }
    if (ext === ".zip") {
      return {
        type: "zip" as const,
        filename: basename(targetPath),
        bytes: readFileSync(targetPath),
        displayPath: relative(process.cwd(), targetPath) || basename(targetPath),
        defaultOutputDir: undefined,
      };
    }
    throw new CliError("Deploy file must be .zip or .html.", 1);
  }

  if (!stat.isDirectory()) {
    throw new CliError(`Deploy path is not a file or directory: ${targetPath}`, 1);
  }
  if (!existsSync(join(targetPath, "index.html"))) {
    throw new CliError(`Static output directory must contain index.html: ${targetPath}`, 1);
  }
  const bytes = createZip(targetPath);
  return {
    type: "zip" as const,
    filename: `${normalizeProjectName(readPackageName() ?? basename(process.cwd()))}.zip`,
    bytes,
    displayPath: relative(process.cwd(), targetPath) || ".",
    defaultOutputDir: relative(process.cwd(), targetPath) || ".",
  };
}

async function uploadArtifact(
  uploadUrl: string,
  headers: Record<string, string> | undefined,
  bytes: Uint8Array,
) {
  const response = await fetch(uploadUrl, {
    method: "PUT",
    headers: headers ?? { "content-type": "application/zip" },
    body: Buffer.from(bytes),
  });
  if (!response.ok) {
    throw new CliError(`Upload failed with status ${response.status}`, 1);
  }
  console.log("Uploaded.");
}

async function waitForDeployment(token: string, deploymentId: string) {
  const deadline = Date.now() + 180_000;
  while (Date.now() < deadline) {
    const deployment = await api<{
      status: string;
      url: string | null;
      error_code: string | null;
      error_message: string | null;
    }>(`/api/deployments/${deploymentId}`, {
      method: "GET",
      token,
    });
    if (deployment.status === "success" && deployment.url) {
      return deployment;
    }
    if (FINAL_FAILURE_STATUSES.has(deployment.status)) {
      throw new CliError(deployment.error_message ?? `Deployment failed: ${deployment.status}`, 1, {
        code: deployment.error_code ?? deployment.status,
      });
    }
    process.stdout.write(".");
    await sleep(2000);
  }
  throw new CliError("Deployment polling timed out.", 1, { code: "DEPLOY_POLL_TIMEOUT" });
}

async function listProjects(token: string) {
  const data = await api<{
    items: Array<{ id: string; name: string; status: string; url: string }>;
  }>("/api/projects", { method: "GET", token });
  return data.items;
}

function printProjects(projects: Array<{ id: string; name: string; status: string; url: string }>) {
  for (const project of projects) {
    console.log(`${project.id}\t${project.name}\t${project.status}\t${project.url}`);
  }
}

async function api<T>(
  path: string,
  options: { method: string; token?: string; body?: unknown },
): Promise<T> {
  const config = await readGlobalConfig();
  const baseUrl = getApiBaseUrl(config);
  const response = await fetch(`${baseUrl}${path}`, {
    method: options.method,
    headers: {
      accept: "application/json",
      ...(options.token ? { authorization: `Bearer ${options.token}` } : {}),
      ...(options.body ? { "content-type": "application/json" } : {}),
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const envelope = (await response.json().catch(() => null)) as ApiEnvelope<T> | null;
  if (!response.ok || !envelope?.ok) {
    const code = envelope && !envelope.ok ? envelope.error.code : `HTTP_${response.status}`;
    const message = envelope && !envelope.ok ? envelope.error.message : response.statusText;
    throw new CliError(message || code, 1, {
      ...(envelope && !envelope.ok ? envelope.error.details : undefined),
      code,
    });
  }
  return envelope.data;
}

async function requireToken() {
  const envToken = process.env.VNEXT_TOKEN?.trim();
  if (envToken) {
    return envToken;
  }
  const config = await readGlobalConfig();
  if (config.token) {
    return config.token;
  }
  throw new CliError("Not logged in. Run vnext login first.", 1);
}

async function readGlobalConfig(): Promise<GlobalConfig> {
  if (!existsSync(GLOBAL_CONFIG_FILE)) {
    return {};
  }
  try {
    return JSON.parse(await readFile(GLOBAL_CONFIG_FILE, "utf8")) as GlobalConfig;
  } catch {
    throw new CliError(`Invalid global config: ${GLOBAL_CONFIG_FILE}`, 1);
  }
}

async function writeGlobalConfig(config: GlobalConfig) {
  await mkdir(dirname(GLOBAL_CONFIG_FILE), { recursive: true });
  await writeFile(GLOBAL_CONFIG_FILE, `${JSON.stringify(config, null, 2)}\n`, { mode: 0o600 });
}

async function requireProjectConfig(): Promise<ProjectConfig> {
  const config = await readProjectConfigIfExists();
  if (!config) {
    throw new CliError("Current directory is not linked. Run vnext link or vnext deploy first.", 1);
  }
  return config;
}

async function readProjectConfigIfExists(): Promise<ProjectConfig | null> {
  const file = resolve(PROJECT_CONFIG_FILE);
  if (!existsSync(file)) {
    return null;
  }
  try {
    return JSON.parse(await readFile(file, "utf8")) as ProjectConfig;
  } catch {
    throw new CliError(`Invalid project config: ${file}`, 1);
  }
}

async function writeProjectConfig(project: ProjectConfig) {
  await mkdir(resolve(".vnext"), { recursive: true });
  await writeFile(resolve(PROJECT_CONFIG_FILE), `${JSON.stringify(project, null, 2)}\n`);
}

function createZip(root: string) {
  const files: Record<string, Uint8Array> = {};
  walk(root, root, files);
  if (!files["index.html"]) {
    throw new CliError("Static output directory must contain index.html.", 1);
  }
  return zipSync(files, { level: 6 });
}

function walk(root: string, current: string, files: Record<string, Uint8Array>) {
  for (const entry of readdirSync(current, { withFileTypes: true })) {
    if (shouldSkip(entry.name)) continue;
    const fullPath = join(current, entry.name);
    const relPath = relative(root, fullPath).split(sep).join("/");
    if (entry.isDirectory()) {
      walk(root, fullPath, files);
    } else if (entry.isFile()) {
      files[relPath] = readFileSync(fullPath);
    }
  }
}

function shouldSkip(name: string) {
  return [".git", ".vnext", "node_modules", ".DS_Store"].includes(name) || name.startsWith(".env");
}

function maybeRunBuild() {
  const packageJson = readPackageJson();
  if (!packageJson?.scripts?.build) {
    return;
  }
  const manager = detectPackageManager();
  const command: [string, string[]] =
    manager === "npm" ? ["npm", ["run", "build"]] : [manager, ["build"]];
  console.log(`No static output found. Running ${command[0]} ${command[1].join(" ")}...`);
  const result = spawnSync(command[0], command[1], { stdio: "inherit", shell: false });
  if (result.status !== 0) {
    throw new CliError("Build command failed.", result.status ?? 1);
  }
}

function detectOutputDir() {
  return CANDIDATE_DIRS.find((dir) => existsSync(resolve(dir, "index.html")));
}

function detectPackageManager() {
  if (existsSync("pnpm-lock.yaml")) return "pnpm";
  if (existsSync("yarn.lock")) return "yarn";
  if (existsSync("bun.lockb")) return "bun";
  return "npm";
}

function readPackageName() {
  return readPackageJson()?.name;
}

function readPackageJson(): { name?: string; scripts?: Record<string, string> } | null {
  if (!existsSync("package.json")) return null;
  try {
    return JSON.parse(readFileSync("package.json", "utf8")) as {
      name?: string;
      scripts?: Record<string, string>;
    };
  } catch {
    return null;
  }
}

function writeAgentsHint(project: ProjectConfig) {
  const markerStart = "<!-- vnext:start -->";
  const markerEnd = "<!-- vnext:end -->";
  const block = `${markerStart}
## Deploy with vnext

This project is linked to vnext.

- Project ID: \`${project.project_id}\`
- Config: \`.vnext/config.json\`
- Deploy: \`vnext deploy\`

${markerEnd}`;
  const file = resolve("AGENTS.md");
  const existing = existsSync(file) ? readFileSync(file, "utf8") : "";
  const next =
    existing.includes(markerStart) && existing.includes(markerEnd)
      ? existing.replace(
          new RegExp(`${escapeRegExp(markerStart)}[\\s\\S]*?${escapeRegExp(markerEnd)}`),
          block,
        )
      : `${existing.trim() ? `${existing.trim()}\n\n` : ""}${block}\n`;
  writeFileSync(file, next);
}

function normalizeProjectName(value: string) {
  const normalized = value
    .replace(/^@[^/]+\//, "")
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
  return normalized.length >= 2 ? normalized : "site";
}

function parseArgs(argv: string[]): CliOptions {
  if (argv[0] === "--") argv.shift();
  const [command = "help", ...rest] = argv;
  const args: string[] = [];
  const flags: Record<string, string | boolean> = {};
  for (let index = 0; index < rest.length; index += 1) {
    const value = rest[index] as string;
    if (!value.startsWith("--")) {
      args.push(value);
      continue;
    }
    const [rawKey, inlineValue] = value.slice(2).split("=", 2);
    if (inlineValue !== undefined) {
      flags[rawKey] = inlineValue;
      continue;
    }
    const next = rest[index + 1];
    if (!next || next.startsWith("--")) {
      flags[rawKey] = true;
      continue;
    }
    flags[rawKey] = next;
    index += 1;
  }
  return { command, args, flags };
}

function stringFlag(cli: CliOptions, name: string) {
  const value = cli.flags[name];
  return typeof value === "string" ? value : undefined;
}

function getApiBaseUrl(config: GlobalConfig) {
  return process.env.VNEXT_API_BASE_URL ?? config.api_base_url ?? DEFAULT_API_BASE_URL;
}

function getWebOrigin(config: GlobalConfig) {
  return process.env.VNEXT_WEB_ORIGIN ?? config.web_origin ?? DEFAULT_WEB_ORIGIN;
}

function openUrl(url: string) {
  const command = platform() === "darwin" ? "open" : platform() === "win32" ? "cmd" : "xdg-open";
  const args = platform() === "win32" ? ["/c", "start", "", url] : [url];
  spawnSync(command, args, { stdio: "ignore" });
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MiB`;
}

function sleep(ms: number) {
  return new Promise((resolvePromise) => setTimeout(resolvePromise, ms));
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function printHelp() {
  console.log(`vnext CLI

Commands:
  vnext login [--no-open]
  vnext whoami
  vnext deploy [path] [--name <name>] [--no-build]
  vnext link [--project-id <id>]
  vnext projects [--json]
  vnext status [--json]
  vnext open [--dashboard]
  vnext logout

Environment:
  VNEXT_TOKEN         Use a token without logging in.
  VNEXT_API_BASE_URL Override API base URL.
  VNEXT_WEB_ORIGIN   Override web origin.`);
}

function printError(message: string, details?: Record<string, unknown>) {
  console.error(`Error: ${message}`);
  if (details && Object.values(details).some((value) => value !== null && value !== undefined)) {
    console.error(JSON.stringify(details));
  }
}

class CliError extends Error {
  readonly exitCode: number;
  readonly details?: Record<string, unknown>;

  constructor(message: string, exitCode = 1, details?: Record<string, unknown>) {
    super(message);
    this.name = "CliError";
    this.exitCode = exitCode;
    this.details = details;
  }
}

main().catch((error) => {
  if (error instanceof CliError) {
    printError(error.message, error.details);
    process.exit(error.exitCode);
  }
  printError(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
