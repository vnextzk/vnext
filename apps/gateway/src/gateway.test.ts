import {
  createAttributionBadgeScript,
  createMaintenanceResponse,
  effectiveRoutePlan,
  isStrongCachePath,
  normalizePath,
  normalizeRetryAfterSeconds,
  normalizeSampleRate,
  resolveGatewayLocale,
  shouldShowAttributionBadge,
  shouldSpaFallback,
  subdomainFromHost,
} from "./index.js";

assertEqual(subdomainFromHost("abc123.vnxt.cc", "vnxt.cc"), "abc123", "random subdomain");
assertEqual(subdomainFromHost("www.vnxt.cc", "vnxt.cc"), "www", "platform subdomain");
assertEqual(subdomainFromHost("vnxt.cc", "vnxt.cc"), null, "bare domain");
assertEqual(subdomainFromHost("a.b.vnxt.cc", "vnxt.cc"), null, "nested subdomain");
assertEqual(subdomainFromHost("abc123.example.com", "vnxt.cc"), null, "wrong base domain");

assertEqual(normalizePath("/"), "index.html", "root path");
assertEqual(normalizePath("/assets/app.js"), "assets/app.js", "asset path");
assertEqual(normalizePath("/docs%2Fintro"), "docs/intro", "encoded slash");

assertEqual(
  shouldSpaFallback(
    new Request("https://abc123.vnxt.cc/dashboard", {
      method: "GET",
      headers: { accept: "text/html" },
    }),
    "/dashboard",
  ),
  true,
  "html wildcard fallback",
);
assertEqual(
  shouldSpaFallback(
    new Request("https://abc123.vnxt.cc/assets/missing.js", {
      method: "GET",
      headers: { accept: "text/html" },
    }),
    "/assets/missing.js",
  ),
  false,
  "asset path must not fallback",
);
assertEqual(
  shouldSpaFallback(
    new Request("https://abc123.vnxt.cc/dashboard", {
      method: "POST",
      headers: { accept: "text/html" },
    }),
    "/dashboard",
  ),
  false,
  "non-get must not fallback",
);

assertEqual(isStrongCachePath("assets/app.js"), true, "js strong cache");
assertEqual(isStrongCachePath("index.html"), false, "html no strong cache");

assertEqual(normalizeRetryAfterSeconds("120"), 120, "valid retry after");
assertEqual(normalizeRetryAfterSeconds("0"), 300, "invalid retry after fallback");
const maintenanceResponse = createMaintenanceResponse(120);
assertEqual(maintenanceResponse.status, 503, "maintenance status");
assertEqual(maintenanceResponse.headers.get("retry-after"), "120", "maintenance retry-after");

assertEqual(effectiveRoutePlan({ plan: "free" }), "free", "free route plan");
assertEqual(effectiveRoutePlan({ plan: "pro" }), "pro", "pro route plan");
assertEqual(
  effectiveRoutePlan({ plan: "pro", plan_expires_at: "2000-01-01T00:00:00.000Z" }),
  "free",
  "expired pro route plan",
);
assertEqual(
  shouldShowAttributionBadge({
    plan: "pro",
    show_attribution_badge: false,
    plan_expires_at: "2000-01-01T00:00:00.000Z",
  }),
  true,
  "expired pro must show attribution badge",
);
assertEqual(
  shouldShowAttributionBadge({ plan: "pro", show_attribution_badge: false }),
  false,
  "active pro can hide attribution badge",
);

const badgeScript = createAttributionBadgeScript("vnxt-test-host");
assertEqual(
  badgeScript.includes("vnext-free-watermark"),
  false,
  "badge script must not expose legacy fixed selector",
);
assertEqual(badgeScript.includes("vnxt-test-host"), true, "badge script uses random host id");
assertEqual(
  badgeScript.includes("/__vnext/attribution.js"),
  true,
  "badge script uses cacheable loader",
);
assertEqual(badgeScript.includes("data-vnext-srcdoc="), true, "badge script carries srcdoc");
assertEqual(
  badgeScript.includes("querySelectorAll"),
  false,
  "badge guard must not scan the whole document",
);
assertEqual(
  countOccurrences(badgeScript, "</script>"),
  1,
  "badge script must only expose its own closing script tag",
);
assertEqual(
  badgeScript.includes("document.querySelector(&quot;button&quot;)"),
  true,
  "badge iframe srcdoc script must be attribute escaped",
);

assertEqual(normalizeSampleRate(undefined), 1, "missing sample rate defaults to full tracking");
assertEqual(normalizeSampleRate("0.25"), 0.25, "valid sample rate");
assertEqual(normalizeSampleRate("2"), 1, "sample rate caps high values");
assertEqual(normalizeSampleRate("-1"), 0, "sample rate floors low values");

assertEqual(
  resolveGatewayLocale(new Request("https://demo.vnxt.cc/?lang=ja")),
  "ja",
  "query locale wins",
);
assertEqual(
  resolveGatewayLocale(
    new Request("https://demo.vnxt.cc/", {
      headers: {
        cookie: "theme=dark; vnext-locale=zh-TW",
        "accept-language": "en-US,en;q=0.9",
      },
    }),
  ),
  "zh-TW",
  "locale cookie wins over accept language",
);
assertEqual(
  resolveGatewayLocale(
    new Request("https://demo.vnxt.cc/", {
      headers: { "accept-language": "fr-FR,zh-Hant;q=0.8,en;q=0.7" },
    }),
  ),
  "zh-TW",
  "accept language maps traditional Chinese",
);
assertEqual(
  resolveGatewayLocale(
    new Request("https://demo.vnxt.cc/", {
      headers: { "accept-language": "fr-FR,ko-KR;q=0.6,en-US;q=0.9" },
    }),
  ),
  "en",
  "accept language respects q weight",
);
assertEqual(
  resolveGatewayLocale(
    new Request("https://demo.vnxt.cc/", {
      headers: { "accept-language": "fr-FR,es-ES;q=0.9" },
    }),
  ),
  "en",
  "unknown locale falls back to english",
);

console.log("gateway routing helpers ok");

function assertEqual(actual: unknown, expected: unknown, message: string) {
  if (actual !== expected) {
    throw new Error(`${message}: expected ${String(expected)}, got ${String(actual)}`);
  }
}

function countOccurrences(value: string, search: string) {
  return value.split(search).length - 1;
}
