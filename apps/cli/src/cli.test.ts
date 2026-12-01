import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { mkdtemp } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";

const temp = await mkdtemp(join(tmpdir(), "vnext-cli-"));
try {
  const cliPath = new URL("./index.js", import.meta.url).pathname;
  const unauthenticatedHome = join(temp, "unauthenticated-home");
  mkdirSync(unauthenticatedHome);

  const unauthenticated = spawnSync(process.execPath, [cliPath, "whoami"], {
    cwd: temp,
    env: { ...process.env, HOME: unauthenticatedHome, VNEXT_TOKEN: "" },
    encoding: "utf8",
  });
  if (unauthenticated.status === 0) {
    throw new Error("whoami without token should fail");
  }
  if (!unauthenticated.stderr.startsWith("Error: ")) {
    throw new Error("cli failures must start with Error prefix");
  }

  const loginHome = join(temp, "home");
  mkdirSync(loginHome);
  const loginApi = await startLoginApi();
  try {
    const login = await spawnCli(process.execPath, [cliPath, "login", "--no-open"], {
      cwd: temp,
      env: {
        ...process.env,
        HOME: loginHome,
        VNEXT_API_BASE_URL: `http://127.0.0.1:${loginApi.port}`,
      },
    });
    if (login.status !== 0) {
      throw new Error(`login should succeed: ${login.stderr}`);
    }
    const globalConfig = JSON.parse(
      readFileSync(join(loginHome, ".vnext", "config.json"), "utf8"),
    ) as { token?: string; user?: { username?: string } };
    if (globalConfig.token !== "vnext_tok_login" || globalConfig.user?.username !== "demo") {
      throw new Error("login should write token and user to global config");
    }
  } finally {
    await loginApi.close();
  }

  const projectDir = join(temp, "demo-site");
  const dist = join(projectDir, "dist");
  mkdirSync(dist, { recursive: true });
  writeFileSync(join(projectDir, "package.json"), JSON.stringify({ name: "demo-site" }));
  writeFileSync(join(dist, "index.html"), "<!doctype html><title>ok</title>");

  const api = await startDeployApi();
  try {
    const deploy = await spawnCli(process.execPath, [cliPath, "deploy"], {
      cwd: projectDir,
      env: {
        ...process.env,
        VNEXT_TOKEN: "vnext_tok_test",
        VNEXT_API_BASE_URL: `http://127.0.0.1:${api.port}`,
        VNEXT_WEB_ORIGIN: "http://127.0.0.1:5173",
      },
    });
    if (deploy.status !== 0) {
      throw new Error(`deploy should succeed: ${deploy.stderr}`);
    }
    const configPath = join(projectDir, ".vnext", "config.json");
    if (!existsSync(configPath)) {
      throw new Error("deploy should write .vnext/config.json");
    }
    const config = JSON.parse(readFileSync(configPath, "utf8")) as {
      project_id?: string;
      output_dir?: string;
      url?: string;
    };
    if (config.project_id !== "p_test" || config.output_dir !== "dist") {
      throw new Error("project config should include project id and output dir");
    }
    if (!existsSync(join(projectDir, "AGENTS.md"))) {
      throw new Error("deploy should write AGENTS.md hint");
    }
  } finally {
    await api.close();
  }

  console.log("cli smoke ok");
} finally {
  rmSync(temp, { recursive: true, force: true });
}

async function startLoginApi() {
  let pollCount = 0;
  const server = createServer((request, response) => {
    if (request.method === "POST" && request.url === "/api/cli/device-authorizations") {
      response.writeHead(200, { "content-type": "application/json" });
      response.end(
        JSON.stringify({
          ok: true,
          data: {
            device_code: "vnext_device_test",
            user_code: "ABC12345",
            verification_uri_complete: "https://vnext.cc/cli/authorize?code=ABC12345",
            expires_in: 30,
            interval: 1,
          },
          request_id: "req_test",
        }),
      );
      return;
    }
    if (request.method === "POST" && request.url === "/api/cli/device-authorizations/token") {
      pollCount += 1;
      response.writeHead(pollCount === 1 ? 400 : 200, { "content-type": "application/json" });
      response.end(
        pollCount === 1
          ? JSON.stringify({
              ok: false,
              error: {
                code: "AUTHORIZATION_PENDING",
                message: "CLI authorization pending.",
                details: { interval: 1 },
              },
              request_id: "req_test",
            })
          : JSON.stringify({
              ok: true,
              data: {
                token: "vnext_tok_login",
                user: {
                  id: "u_test",
                  username: "demo",
                  email: "demo@example.com",
                  plan: "free",
                },
              },
              request_id: "req_test",
            }),
      );
      return;
    }
    response.writeHead(404, { "content-type": "application/json" });
    response.end(
      JSON.stringify({
        ok: false,
        error: { code: "NOT_FOUND", message: "Not found." },
        request_id: "req_test",
      }),
    );
  });
  await new Promise<void>((resolveListen) => server.listen(0, "127.0.0.1", resolveListen));
  return {
    port: addressPort(server),
    close: () => new Promise<void>((resolveClose) => server.close(() => resolveClose())),
  };
}

async function startDeployApi() {
  const server = createServer((request, response) => {
    if (request.method === "POST" && request.url === "/api/projects") {
      response.writeHead(200, { "content-type": "application/json" });
      response.end(
        JSON.stringify({
          ok: true,
          data: { project_id: "p_test", name: "demo-site", url: "https://demo.vnxt.cc" },
          request_id: "req_test",
        }),
      );
      return;
    }
    if (request.method === "POST" && request.url === "/api/projects/p_test/deployments") {
      response.writeHead(200, { "content-type": "application/json" });
      response.end(
        JSON.stringify({
          ok: true,
          data: {
            deployment_id: "d_test",
            upload: {
              upload_url: `http://127.0.0.1:${addressPort(server)}/upload`,
              upload_headers: { "content-type": "application/zip" },
            },
          },
          request_id: "req_test",
        }),
      );
      return;
    }
    if (request.method === "PUT" && request.url === "/upload") {
      request.resume();
      response.writeHead(200);
      response.end();
      return;
    }
    if (request.method === "POST" && request.url === "/api/deployments/d_test/complete-upload") {
      response.writeHead(200, { "content-type": "application/json" });
      response.end(
        JSON.stringify({ ok: true, data: { status: "pending" }, request_id: "req_test" }),
      );
      return;
    }
    if (request.method === "GET" && request.url === "/api/deployments/d_test") {
      response.writeHead(200, { "content-type": "application/json" });
      response.end(
        JSON.stringify({
          ok: true,
          data: {
            status: "success",
            url: "https://demo.vnxt.cc",
            error_code: null,
            error_message: null,
          },
          request_id: "req_test",
        }),
      );
      return;
    }
    response.writeHead(404, { "content-type": "application/json" });
    response.end(
      JSON.stringify({
        ok: false,
        error: { code: "NOT_FOUND", message: "Not found." },
        request_id: "req_test",
      }),
    );
  });
  await new Promise<void>((resolveListen) => server.listen(0, "127.0.0.1", resolveListen));
  return {
    port: addressPort(server),
    close: () => new Promise<void>((resolveClose) => server.close(() => resolveClose())),
  };
}

function addressPort(server: ReturnType<typeof createServer>) {
  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("failed to read server port");
  }
  return address.port;
}

function spawnCli(
  command: string,
  args: string[],
  options: { cwd: string; env: NodeJS.ProcessEnv },
): Promise<{ status: number | null; stdout: string; stderr: string }> {
  return new Promise((resolveProcess, rejectProcess) => {
    const child = spawn(command, args, {
      cwd: options.cwd,
      env: options.env,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });
    child.on("error", rejectProcess);
    child.on("close", (status) => resolveProcess({ status, stdout, stderr }));
  });
}
