type Env = {
  ROUTES: KVNamespace;
  CONFIG: KVNamespace;
  ASSETS: R2Bucket;
  MAINTENANCE_QUEUE: Queue;
  STATS_QUEUE?: Queue;
  APP_BASE_DOMAIN: string;
  STATS_SAMPLE_RATE?: string;
};

type RouteValue = {
  project_id: string;
  deployment_id: string;
  r2_prefix: string;
  plan?: "free" | "pro";
  show_attribution_badge?: boolean;
  plan_expires_at?: string | null;
  offline?: boolean;
  password_enabled?: boolean;
  password?: string;
  updated_at: string;
};

type GatewayLocale = "zh-CN" | "en" | "zh-TW" | "ja" | "ko";

const DEFAULT_GATEWAY_LOCALE: GatewayLocale = "en";
const GATEWAY_LOCALES: GatewayLocale[] = ["zh-CN", "en", "zh-TW", "ja", "ko"];

const GATEWAY_COPY: Record<
  GatewayLocale,
  {
    htmlLang: string;
    notFoundTitle: string;
    notFoundBefore: string;
    notFoundAfter: string;
    passwordTitle: string;
    passwordHeading: string;
    passwordPlaceholder: string;
    passwordError: string;
    passwordSubmit: string;
  }
> = {
  "zh-CN": {
    htmlLang: "zh-CN",
    notFoundTitle: "404 — vnext",
    notFoundBefore: "无法找到 ",
    notFoundAfter: " 对应的站点",
    passwordTitle: "密码访问 — vnext",
    passwordHeading: "密码访问",
    passwordPlaceholder: "请输入访问密码",
    passwordError: "密码错误，请重试",
    passwordSubmit: "确认访问",
  },
  en: {
    htmlLang: "en",
    notFoundTitle: "404 — vnext",
    notFoundBefore: "No site is configured for ",
    notFoundAfter: "",
    passwordTitle: "Password required — vnext",
    passwordHeading: "Password required",
    passwordPlaceholder: "Enter access password",
    passwordError: "Incorrect password. Try again.",
    passwordSubmit: "Continue",
  },
  "zh-TW": {
    htmlLang: "zh-TW",
    notFoundTitle: "404 — vnext",
    notFoundBefore: "找不到 ",
    notFoundAfter: " 對應的站點",
    passwordTitle: "密碼存取 — vnext",
    passwordHeading: "密碼存取",
    passwordPlaceholder: "請輸入存取密碼",
    passwordError: "密碼錯誤，請重試",
    passwordSubmit: "確認存取",
  },
  ja: {
    htmlLang: "ja",
    notFoundTitle: "404 — vnext",
    notFoundBefore: "",
    notFoundAfter: " に対応するサイトが見つかりません",
    passwordTitle: "パスワードが必要です — vnext",
    passwordHeading: "パスワードが必要です",
    passwordPlaceholder: "アクセスパスワードを入力",
    passwordError: "パスワードが違います。もう一度お試しください。",
    passwordSubmit: "続行",
  },
  ko: {
    htmlLang: "ko",
    notFoundTitle: "404 — vnext",
    notFoundBefore: "",
    notFoundAfter: "에 연결된 사이트를 찾을 수 없습니다",
    passwordTitle: "비밀번호가 필요합니다 — vnext",
    passwordHeading: "비밀번호가 필요합니다",
    passwordPlaceholder: "접근 비밀번호 입력",
    passwordError: "비밀번호가 올바르지 않습니다. 다시 시도하세요.",
    passwordSubmit: "계속",
  },
};

function notFound() {
  return new Response("Not Found", { status: 404 });
}

function siteNotFound(hostname: string, locale: GatewayLocale) {
  const copy = GATEWAY_COPY[locale];
  const html = `<!DOCTYPE html>
<html lang="${copy.htmlLang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(copy.notFoundTitle)}</title>
<style>
*,*::before,*::after{margin:0;padding:0;box-sizing:border-box}
html{-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale;text-rendering:optimizeLegibility}
body{min-height:100dvh;display:flex;align-items:center;justify-content:center;position:relative;overflow:hidden;font-family:'Inter','Geist Variable','SF Pro Text',-apple-system,BlinkMacSystemFont,'Segoe UI',system-ui,sans-serif;background:#f8f8f8;color:#111827}
body::before{content:'';position:fixed;inset:0;background-image:radial-gradient(rgba(15,23,42,.05) 1px,transparent 1px);background-size:14px 14px;pointer-events:none}
body::after{content:'';position:fixed;inset:0;background:radial-gradient(ellipse 80% 60% at 50% 0%,rgba(124,58,237,.06),transparent 70%),radial-gradient(ellipse 100% 80% at 50% 100%,rgba(17,24,39,.04),transparent 70%);pointer-events:none}
.wrap{position:relative;z-index:1;text-align:center;padding:2rem 1.5rem}
.code{font-size:clamp(4.5rem,14vw,8rem);font-weight:700;line-height:1;letter-spacing:-.05em;color:rgba(17,24,39,.82);user-select:none;font-family:'Inter','Geist Variable',system-ui,sans-serif}
.line{width:32px;height:1.5px;margin:2rem auto 0;background:#7c3aed;opacity:.6;border-radius:1px}
.sub{margin-top:1.25rem;font-size:.75rem;font-weight:400;letter-spacing:.01em;color:#9ca3af;line-height:1.6}
.sub code{font-family:'Geist Mono','JetBrains Mono',ui-monospace,monospace;font-size:.6875rem;padding:.15em .45em;border-radius:4px;background:rgba(15,23,42,.035);color:#6b7280;letter-spacing:0}
.foot{margin-top:3rem;font-size:.625rem;letter-spacing:.02em;color:#c8c8c8}
.foot a{color:#b0b0b0;text-decoration:none;font-weight:500;transition:color .2s}
.foot a:hover{color:#7c3aed}
@media(prefers-color-scheme:dark){
body{background:#171717;color:#ededed}
body::before{background-image:radial-gradient(rgba(255,255,255,.04) 1px,transparent 1px)}
body::after{background:radial-gradient(ellipse 80% 60% at 50% 0%,rgba(139,92,246,.06),transparent 70%),radial-gradient(ellipse 100% 80% at 50% 100%,rgba(255,255,255,.04),transparent 70%)}
.code{color:rgba(237,237,237,.82)}
.sub{color:#555}
.sub code{background:rgba(255,255,255,.04);color:#666}
.foot{color:#333}
.foot a{color:#555}
.foot a:hover{color:#a78bfa}
}
</style>
</head>
<body>
<div class="wrap">
  <div class="code">404</div>
  <div class="line"></div>
  <div class="sub">${escapeHtml(copy.notFoundBefore)}<code>${escapeHtml(hostname)}</code>${escapeHtml(copy.notFoundAfter)}</div>
  <div class="foot"><a href="https://vnext.cc" rel="noreferrer">vnext</a></div>
</div>
</body>
</html>`;
  return new Response(html, {
    status: 404,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-cache",
    },
  });
}

export function resolveGatewayLocale(request: Request, url = new URL(request.url)): GatewayLocale {
  const queryLocale = normalizeGatewayLocale(
    url.searchParams.get("lang") ?? url.searchParams.get("locale"),
  );
  if (queryLocale) return queryLocale;

  const cookieLocale = normalizeGatewayLocale(
    readCookie(request.headers.get("cookie"), "vnext-locale"),
  );
  if (cookieLocale) return cookieLocale;

  const legacyCookieLocale = normalizeGatewayLocale(
    readCookie(request.headers.get("cookie"), "vnext_locale"),
  );
  if (legacyCookieLocale) return legacyCookieLocale;

  return localeFromAcceptLanguage(request.headers.get("accept-language")) ?? DEFAULT_GATEWAY_LOCALE;
}

function localeFromAcceptLanguage(header: string | null): GatewayLocale | null {
  if (!header) return null;
  return (
    header
      .split(",")
      .map((part, index) => {
        const [rawTag, ...params] = part.trim().split(";");
        const q = params
          .map((param) => param.trim())
          .find((param) => param.startsWith("q="))
          ?.slice(2);
        const parsedQ = q === undefined ? 1 : Number(q);
        return {
          index,
          locale: normalizeGatewayLocale(rawTag),
          q: Number.isFinite(parsedQ) ? parsedQ : 0,
        };
      })
      .filter((item) => item.locale && item.q > 0)
      .sort((a, b) => b.q - a.q || a.index - b.index)[0]?.locale ?? null
  );
}

function normalizeGatewayLocale(value: string | null | undefined): GatewayLocale | null {
  if (!value) return null;
  const normalized = value.trim().replace(/_/g, "-");
  if ((GATEWAY_LOCALES as string[]).includes(normalized)) {
    return normalized as GatewayLocale;
  }

  const lower = normalized.toLowerCase();
  if (lower === "zh" || lower.startsWith("zh-hans") || lower.startsWith("zh-cn")) {
    return "zh-CN";
  }
  if (
    lower.startsWith("zh-hant") ||
    lower.startsWith("zh-tw") ||
    lower.startsWith("zh-hk") ||
    lower.startsWith("zh-mo")
  ) {
    return "zh-TW";
  }
  if (lower === "en" || lower.startsWith("en-")) return "en";
  if (lower === "ja" || lower.startsWith("ja-")) return "ja";
  if (lower === "ko" || lower.startsWith("ko-")) return "ko";
  return null;
}

function readCookie(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null;
  const target = `${name}=`;
  for (const part of cookieHeader.split(";")) {
    const trimmed = part.trim();
    if (trimmed.startsWith(target)) {
      try {
        return decodeURIComponent(trimmed.slice(target.length));
      } catch {
        return null;
      }
    }
  }
  return null;
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function passwordPage(hostname: string, returnPath: string, locale: GatewayLocale) {
  const copy = GATEWAY_COPY[locale];
  const html = `<!DOCTYPE html>
<html lang="${copy.htmlLang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(copy.passwordTitle)}</title>
<style>
*,*::before,*::after{margin:0;padding:0;box-sizing:border-box}
html{-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale;text-rendering:optimizeLegibility}
body{min-height:100dvh;display:flex;align-items:center;justify-content:center;position:relative;overflow:hidden;font-family:'Inter','Geist Variable','SF Pro Text',-apple-system,BlinkMacSystemFont,'Segoe UI',system-ui,sans-serif;background:#f8f8f8;color:#111827}
body::before{content:'';position:fixed;inset:0;background-image:radial-gradient(rgba(15,23,42,.05) 1px,transparent 1px);background-size:14px 14px;pointer-events:none}
body::after{content:'';position:fixed;inset:0;background:radial-gradient(ellipse 80% 60% at 50% 0%,rgba(124,58,237,.06),transparent 70%),radial-gradient(ellipse 100% 80% at 50% 100%,rgba(17,24,39,.04),transparent 70%);pointer-events:none}
.wrap{position:relative;z-index:1;text-align:center;padding:2rem 1.5rem;width:100%;max-width:320px}
.icon{margin:0 auto 1.5rem;width:40px;height:40px;border-radius:12px;border:1px solid rgba(0,0,0,.08);background:#fff;display:flex;align-items:center;justify-content:center;box-shadow:0 1px 2px rgba(0,0,0,.04)}
.icon svg{width:18px;height:18px;color:#7c3aed;opacity:.7}
h1{font-size:.875rem;font-weight:600;letter-spacing:-.01em;color:#111827;line-height:1.4;margin-bottom:.25rem}
.sub{font-size:.6875rem;color:#9ca3af;margin-bottom:1.75rem;font-family:'Geist Mono','JetBrains Mono',ui-monospace,monospace}
.form{display:flex;flex-direction:column;gap:.625rem}
.input{width:100%;height:40px;padding:0 .875rem;border-radius:10px;border:1px solid rgba(0,0,0,.1);background:#fff;font-size:.8125rem;font-family:inherit;color:#111827;outline:none;transition:border-color .2s,box-shadow .2s}
.input:focus{border-color:#7c3aed;box-shadow:0 0 0 3px rgba(124,58,237,.1)}
.input::placeholder{color:#c0c0c0}
.btn{width:100%;height:40px;border-radius:10px;border:0;background:#111827;color:#fff;font-size:.8125rem;font-weight:500;font-family:inherit;cursor:pointer;transition:opacity .2s}
.btn:hover{opacity:.85}
.btn:active{opacity:.75}
.ov{position:fixed;inset:0;z-index:999;display:none;align-items:center;justify-content:center;background:rgba(248,248,248,.85);backdrop-filter:blur(4px);-webkit-backdrop-filter:blur(4px)}
.ov.show{display:flex}
.spin{width:20px;height:20px;border:2px solid rgba(0,0,0,.1);border-top-color:#7c3aed;border-radius:50%;animation:sp .6s linear infinite}
@keyframes sp{to{transform:rotate(360deg)}}
.err{font-size:.6875rem;color:#ef4444;margin-top:-.25rem;display:none}
.foot{margin-top:2.5rem;font-size:.625rem;letter-spacing:.02em;color:#c8c8c8}
.foot a{color:#b0b0b0;text-decoration:none;font-weight:500;transition:color .2s}
.foot a:hover{color:#7c3aed}
@media(prefers-color-scheme:dark){
body{background:#171717;color:#ededed}
body::before{background-image:radial-gradient(rgba(255,255,255,.04) 1px,transparent 1px)}
body::after{background:radial-gradient(ellipse 80% 60% at 50% 0%,rgba(139,92,246,.06),transparent 70%),radial-gradient(ellipse 100% 80% at 50% 100%,rgba(255,255,255,.04),transparent 70%)}
.icon{border-color:rgba(255,255,255,.1);background:rgba(255,255,255,.04);box-shadow:inset 0 1px 0 rgba(255,255,255,.05),0 1px 2px rgba(0,0,0,.3)}
.icon svg{color:#a78bfa}
h1{color:#ededed}
.sub{color:#555}
.input{background:rgba(255,255,255,.05);border-color:rgba(255,255,255,.1);color:#ededed}
.input:focus{border-color:#a78bfa;box-shadow:0 0 0 3px rgba(167,139,250,.12)}
.input::placeholder{color:#444}
.btn{background:#ededed;color:#111827}
.foot{color:#333}
.foot a{color:#555}
.foot a:hover{color:#a78bfa}
.ov{background:rgba(23,23,23,.85)}
.spin{border-color:rgba(255,255,255,.1);border-top-color:#a78bfa}
}
</style>
</head>
<body>
<div class="wrap">
  <div class="icon">
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
  </div>
  <h1>${escapeHtml(copy.passwordHeading)}</h1>
  <div class="sub">${escapeHtml(hostname)}</div>
  <form class="form" method="POST" action="/__vnext/auth">
    <input type="hidden" name="redirect" value="${escapeHtml(returnPath)}" />
    <input class="input" type="password" name="password" placeholder="${escapeHtmlAttribute(copy.passwordPlaceholder)}" autocomplete="off" autofocus required />
    <div class="err" id="err">${escapeHtml(copy.passwordError)}</div>
    <button class="btn" type="submit">${escapeHtml(copy.passwordSubmit)}</button>
  </form>
  <div class="foot"><a href="https://vnext.cc" rel="noreferrer">vnext</a></div>
</div>
<div class="ov" id="ov"><div class="spin"></div></div>
<script>
(function(){
  var p=new URLSearchParams(location.search);
  if(p.get('e')==='1'){
    document.getElementById('err').style.display='block';
    document.querySelector('.input').select();
  }
  document.querySelector('.form').addEventListener('submit',function(){
    document.getElementById('ov').classList.add('show');
    document.querySelector('.btn').disabled=true;
  });
})();
</script>
</body>
</html>`;
  return new Response(html, {
    status: 401,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-cache",
    },
  });
}

async function handlePasswordSubmit(request: Request, route: RouteValue, url: URL) {
  let redirect = "/";
  try {
    const body = await request.formData();
    redirect = (body.get("redirect") as string) || "/";
    if (!redirect.startsWith("/") || redirect.startsWith("//") || redirect.includes("://")) {
      redirect = "/";
    }
    const submitted = body.get("password");
    if (typeof submitted === "string" && submitted === route.password) {
      const headers = new Headers();
      headers.set(
        "set-cookie",
        `vnext-pw-${route.project_id}=${encodeURIComponent(route.password ?? "")}; Path=/; Max-Age=86400; HttpOnly; SameSite=Lax; Secure`,
      );
      headers.set("location", redirect);
      return new Response(null, { status: 302, headers });
    }
  } catch (e) {
    console.warn("Password submit error:", e);
  }
  const headers = new Headers();
  headers.set("location", `${redirect}${redirect.includes("?") ? "&" : "?"}e=1`);
  return new Response(null, { status: 302, headers });
}

function hasPasswordCookie(
  cookieHeader: string,
  projectId: string,
  currentPassword: string,
): boolean {
  const target = `vnext-pw-${projectId}=`;
  for (const part of cookieHeader.split(";")) {
    const trimmed = part.trim();
    if (trimmed.startsWith(target)) {
      try {
        if (decodeURIComponent(trimmed.slice(target.length)) === currentPassword) {
          return true;
        }
      } catch {}
    }
  }
  return false;
}

async function handleAdminAuth(url: URL, env: Env): Promise<Response> {
  const token = url.searchParams.get("token");
  if (!token) {
    return new Response("Missing token", { status: 400 });
  }
  const stored = await env.CONFIG.get("admin_bypass_token");
  if (!stored || token !== stored) {
    return new Response("Invalid token", { status: 403 });
  }
  const ret = url.searchParams.get("return");
  const headers = new Headers();
  headers.set(
    "set-cookie",
    `vnext-admin=${encodeURIComponent(token)}; Domain=.${env.APP_BASE_DOMAIN}; Path=/; Max-Age=86400; HttpOnly; SameSite=Lax; Secure`,
  );
  if (ret?.startsWith("http")) {
    headers.set("location", ret);
    return new Response(null, { status: 302, headers });
  }
  headers.set("content-type", "text/html; charset=utf-8");
  return new Response("<html><body>OK</body></html>", { status: 200, headers });
}

async function handleAdminLogout(url: URL, env: Env): Promise<Response> {
  const ret = url.searchParams.get("return");
  const headers = new Headers();
  headers.set(
    "set-cookie",
    `vnext-admin=; Domain=.${env.APP_BASE_DOMAIN}; Path=/; Max-Age=0; HttpOnly; SameSite=Lax; Secure`,
  );
  if (ret?.startsWith("http")) {
    headers.set("location", ret);
    return new Response(null, { status: 302, headers });
  }
  headers.set("content-type", "text/html; charset=utf-8");
  return new Response("<html><body>OK</body></html>", { status: 200, headers });
}

function extractAdminToken(cookieHeader: string): string | null {
  for (const part of cookieHeader.split(";")) {
    const trimmed = part.trim();
    if (trimmed.startsWith("vnext-admin=")) {
      try {
        return decodeURIComponent(trimmed.slice("vnext-admin=".length));
      } catch {
        return null;
      }
    }
  }
  return null;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const maintenanceResponse = await maybeMaintenanceResponse(env);
    if (maintenanceResponse) {
      return maintenanceResponse;
    }

    const url = new URL(request.url);
    const locale = resolveGatewayLocale(request, url);
    if (url.pathname.startsWith("/api/")) {
      return json({ ok: false, error: "API runtime is not enabled." }, 404);
    }
    if (url.pathname === "/__vnext/attribution.js") {
      return attributionLoaderResponse();
    }
    if (url.pathname === "/__vnext/admin-auth") {
      return handleAdminAuth(url, env);
    }
    if (url.pathname === "/__vnext/admin-logout") {
      return handleAdminLogout(url, env);
    }

    let route: RouteValue | null = null;
    const subdomain = subdomainFromHost(url.hostname, env.APP_BASE_DOMAIN);
    if (subdomain) {
      route = await env.ROUTES.get<RouteValue>(subdomain, "json");
    }
    if (!route || route.offline) {
      route = await env.ROUTES.get<RouteValue>(url.hostname, "json");
    }
    if (!route) {
      return siteNotFound(url.hostname, locale);
    }
    if (route.offline) {
      return siteNotFound(url.hostname, locale);
    }

    // Password protection check
    if (route.password_enabled) {
      if (request.method === "POST" && url.pathname === "/__vnext/auth") {
        return handlePasswordSubmit(request, route, url);
      }

      // 通过 URL 参数设置 admin cookie（首次访问时）
      const urlToken = url.searchParams.get("__admin_token");
      if (urlToken) {
        const stored = await env.CONFIG.get("admin_bypass_token");
        if (stored && urlToken === stored) {
          url.searchParams.delete("__admin_token");
          const cleanUrl = url.pathname + (url.search ? url.search : "") + url.hash;
          const headers = new Headers();
          headers.set("location", cleanUrl);
          headers.set(
            "set-cookie",
            `vnext-admin=${encodeURIComponent(urlToken)}; Domain=.${env.APP_BASE_DOMAIN}; Path=/; Max-Age=86400; HttpOnly; SameSite=Lax; Secure`,
          );
          return new Response(null, { status: 302, headers });
        }
      }

      const cookie = request.headers.get("cookie") ?? "";
      const adminToken = extractAdminToken(cookie);
      if (adminToken) {
        const stored = await env.CONFIG.get("admin_bypass_token");
        if (stored && adminToken === stored) {
          // admin bypass — skip password
        } else if (!hasPasswordCookie(cookie, route.project_id, route.password ?? "")) {
          return passwordPage(url.hostname, url.pathname + url.search, locale);
        }
      } else if (!hasPasswordCookie(cookie, route.project_id, route.password ?? "")) {
        return passwordPage(url.hostname, url.pathname + url.search, locale);
      }
    }

    const response = await serveAsset(request, env, route, url);
    if (response.status === 404 && shouldSpaFallback(request, url.pathname)) {
      const fallback = await serveAsset(request, env, route, new URL("/index.html", url));
      if (fallback.status !== 404) {
        await trackHtmlTraffic(request, env, route, fallback, url.hostname);
        return maybeInjectWatermark(fallback, route);
      }
    }
    await trackHtmlTraffic(request, env, route, response, url.hostname);
    return maybeInjectWatermark(response, route);
  },
};

async function maybeMaintenanceResponse(env: Env) {
  const maintenance = (await env.CONFIG.get("maintenance_mode")) === "true";
  if (!maintenance) {
    return null;
  }
  const retryAfter = normalizeRetryAfterSeconds(
    await env.CONFIG.get("maintenance_retry_after_seconds"),
  );
  return createMaintenanceResponse(retryAfter);
}

export function normalizeRetryAfterSeconds(value: string | null) {
  const parsed = Number(value ?? "300");
  return Number.isInteger(parsed) && parsed > 0 ? parsed : 300;
}

export function createMaintenanceResponse(retryAfterSeconds: number) {
  return json(
    {
      ok: false,
      error: "Platform maintenance is in progress.",
      retry_after_seconds: retryAfterSeconds,
    },
    503,
    { "retry-after": String(retryAfterSeconds) },
  );
}

async function serveAsset(request: Request, env: Env, route: RouteValue, url: URL) {
  const cleanPath = normalizePath(url.pathname);
  const object = await env.ASSETS.get(`${route.r2_prefix}/${cleanPath}`);
  if (!object) {
    return notFound();
  }

  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set("etag", object.httpEtag);
  headers.set("x-vnext-deployment-id", route.deployment_id);

  if (isStrongCachePath(cleanPath)) {
    headers.set("cache-control", "public, max-age=2592000");
  } else if (cleanPath.endsWith(".html")) {
    headers.set("cache-control", "no-cache");
  }

  if (request.method === "HEAD") {
    return new Response(null, { status: 200, headers });
  }

  return new Response(object.body, { status: 200, headers });
}

export function subdomainFromHost(host: string, baseDomain: string) {
  const suffix = `.${baseDomain}`;
  if (!host.endsWith(suffix)) {
    return null;
  }
  const subdomain = host.slice(0, -suffix.length);
  if (!subdomain || subdomain.includes(".")) {
    return null;
  }
  return subdomain;
}

export function normalizePath(pathname: string) {
  let path = pathname;
  try {
    path = decodeURIComponent(pathname);
  } catch {
    path = pathname;
  }
  if (path === "/" || path === "") {
    return "index.html";
  }
  return path.replace(/^\/+/, "");
}

export function shouldSpaFallback(request: Request, pathname: string) {
  if (hasFileExtension(pathname)) {
    return false;
  }
  const accept = request.headers.get("accept") ?? "";
  return request.method === "GET" && (accept.includes("text/html") || accept.includes("*/*"));
}

function hasFileExtension(pathname: string) {
  const last = pathname.split("/").pop() ?? "";
  return /\.[a-zA-Z0-9]{1,12}$/.test(last);
}

export function isStrongCachePath(path: string) {
  return /\.(js|css|png|jpg|jpeg|gif|svg|webp|woff|woff2|ttf|otf|ico)$/i.test(path);
}

function maybeInjectWatermark(response: Response, route: RouteValue) {
  const contentType = response.headers.get("content-type") ?? "";
  if (!shouldShowAttributionBadge(route) || !contentType.includes("text/html")) {
    return response;
  }
  return new HTMLRewriter()
    .on("head", new WatermarkInjector(createWatermarkHostId()))
    .transform(response);
}

export function shouldShowAttributionBadge(
  route: Pick<RouteValue, "show_attribution_badge" | "plan" | "plan_expires_at">,
) {
  if (effectiveRoutePlan(route) !== "pro") {
    return true;
  }
  if (typeof route.show_attribution_badge === "boolean") {
    return route.show_attribution_badge;
  }
  return false;
}

export function effectiveRoutePlan(route: Pick<RouteValue, "plan" | "plan_expires_at">) {
  if (route.plan !== "pro") {
    return "free";
  }
  if (route.plan_expires_at && Date.parse(route.plan_expires_at) <= Date.now()) {
    return "free";
  }
  return "pro";
}

async function trackHtmlTraffic(
  request: Request,
  env: Env,
  route: RouteValue,
  response: Response,
  domain: string,
) {
  if (request.method !== "GET" || response.status !== 200) {
    return;
  }
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("text/html")) {
    return;
  }
  const sampleRate = normalizeSampleRate(env.STATS_SAMPLE_RATE);
  if (sampleRate <= 0 || Math.random() >= sampleRate) {
    return;
  }
  try {
    const ip =
      request.headers.get("cf-connecting-ip") ??
      request.headers.get("x-forwarded-for") ??
      "unknown";
    await statsQueue(env).send({
      type: "html_traffic",
      project_id: route.project_id,
      deployment_id: route.deployment_id,
      domain,
      ip,
      date: new Date().toISOString().slice(0, 10),
      html_pv: 1 / sampleRate,
    });
  } catch (error) {
    console.warn("Failed to enqueue html traffic", route.project_id, error);
  }
}

function statsQueue(env: Env): Queue {
  return env.STATS_QUEUE ?? env.MAINTENANCE_QUEUE;
}

export function normalizeSampleRate(value: string | undefined) {
  const parsed = Number(value ?? "1");
  if (!Number.isFinite(parsed)) return 1;
  if (parsed < 0) return 0;
  if (parsed > 1) return 1;
  return parsed;
}

function createWatermarkHostId() {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return `vnxt-${Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
}

export function createAttributionBadgeScript(hostId: string) {
  const srcdoc = `<!doctype html><html><head><meta charset="utf-8"><base target="_blank"><style>
html,body{margin:0;width:100%;height:100%;overflow:hidden;background:transparent;color-scheme:normal}
.badge{box-sizing:border-box;display:inline-flex;align-items:center;gap:6px;height:34px;padding:6px 7px 6px 10px;border:1px solid rgba(255,255,255,.14);border-radius:10px;background:rgba(12,12,14,.88);-webkit-backdrop-filter:blur(16px);backdrop-filter:blur(16px);color:rgba(255,255,255,.78);font:12px ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;letter-spacing:0;box-shadow:0 10px 28px rgba(0,0,0,.24),inset 0 1px 0 rgba(255,255,255,.08);white-space:nowrap}
a{display:inline-flex;align-items:center;gap:8px;color:inherit;text-decoration:none}
strong{font-weight:650;color:rgba(255,255,255,.96)}
.mark{font:800 16px/1.05 Inter,Geist,ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color:#8b5cf6;text-shadow:0 0 14px rgba(139,92,246,.35)}
button{display:inline-flex;align-items:center;justify-content:center;width:18px;height:18px;margin:0;border:0;border-radius:999px;background:transparent;color:rgba(255,255,255,.58);font:16px/1 ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;cursor:pointer;padding:0}
</style></head><body><div class="badge"><a href="https://vnext.cc" rel="noreferrer" aria-label="Built with vnext"><span class="mark">V</span><span>Built with <strong>vnext</strong></span></a><button type="button" aria-label="Close Built with vnext badge">×</button></div><script>document.querySelector("button").onclick=function(){parent.postMessage({type:"vnxt-attribution-dismiss",token:${JSON.stringify(hostId)}},"*")}</script></body></html>`;
  return `<script src="/__vnext/attribution.js" data-vnext-badge="${escapeHtmlAttribute(hostId)}" data-vnext-srcdoc="${escapeHtmlAttribute(srcdoc)}" async></script>`;
}

function attributionLoaderResponse() {
  return new Response(createAttributionBadgeBoot(), {
    headers: {
      "content-type": "application/javascript; charset=utf-8",
      "cache-control": "public, max-age=2592000",
    },
  });
}

function createAttributionBadgeBoot() {
  const styleEntries = [
    ["position", "fixed"],
    ["right", "14px"],
    ["bottom", "14px"],
    ["width", "174px"],
    ["height", "34px"],
    ["border", "0"],
    ["padding", "0"],
    ["margin", "0"],
    ["background", "transparent"],
    ["color-scheme", "normal"],
    ["display", "block"],
    ["visibility", "visible"],
    ["opacity", "1"],
    ["pointer-events", "auto"],
    ["z-index", "2147483647"],
  ];

  return `(()=>{const s=document.currentScript,hostId=s?.dataset.vnextBadge,srcdoc=s?.dataset.vnextSrcdoc,styles=${jsonForInlineScript(styleEntries)};if(!hostId||!srcdoc)return;const d=document;const append=Node.prototype.appendChild;const remove=Node.prototype.removeChild;const set=CSSStyleDeclaration.prototype.setProperty;let frame=null,attrObserver=null,observed=null,scheduled=false,dismissed=false;function apply(el){for(const [k,v]of styles)set.call(el.style,k,v,"important")}function unwatch(){if(attrObserver)attrObserver.disconnect();attrObserver=null;observed=null}function watch(el){if(observed===el)return;unwatch();observed=el;attrObserver=new MutationObserver(queue);attrObserver.observe(el,{attributes:true,attributeFilter:["style","hidden","id","class"]})}function mount(){if(dismissed)return;let el=d.getElementById(hostId);if(!el){el=d.createElement("iframe");el.id=hostId;el.setAttribute("sandbox","allow-scripts allow-popups allow-top-navigation-by-user-activation");el.setAttribute("title","Platform attribution");el.setAttribute("aria-label","Platform attribution");el.srcdoc=srcdoc}frame=el;unwatch();apply(el);watch(el);const parent=d.body||d.documentElement;if(el.parentNode!==parent)append.call(parent,el)}function queue(){if(scheduled||dismissed)return;scheduled=true;setTimeout(()=>{scheduled=false;mount()},50)}window.addEventListener("message",(event)=>{if(event.source!==frame?.contentWindow||event.data?.type!=="vnxt-attribution-dismiss"||event.data?.token!==hostId)return;dismissed=true;unwatch();if(frame?.parentNode)remove.call(frame.parentNode,frame)},{passive:true});mount();d.addEventListener("DOMContentLoaded",mount,{once:true});new MutationObserver(queue).observe(d.documentElement,{childList:true,subtree:true});setInterval(mount,3000)})();`;
}

function jsonForInlineScript(value: unknown) {
  return JSON.stringify(value).replace(/<\/script/gi, "<\\/script");
}

function escapeHtmlAttribute(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

class WatermarkInjector {
  constructor(private readonly hostId: string) {}

  element(element: Element) {
    element.prepend(createAttributionBadgeScript(this.hostId), { html: true });
  }
}

function json(data: unknown, status = 200, extraHeaders?: HeadersInit) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...extraHeaders,
    },
  });
}
