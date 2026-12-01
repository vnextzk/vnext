import { execFileSync } from "node:child_process";

const locales = ["zh-CN", "en", "zh-TW", "ja", "ko"];
const sourceTitle = "你的项目 #project_name# 已被删除";
const sourceContent =
  "项目：【#project_name#】\n原因：经平台检测，该项目涉嫌部署违法违规或违反平台服务条款的内容，包括但不限于博彩、诈骗、色情低俗、血腥暴力、仇恨歧视、政治敏感、侵权盗版、恶意软件、钓鱼欺诈、违规收集或滥用个人信息等。为保障平台安全与合规，该项目已被删除。";

const wrangler = "./node_modules/.bin/wrangler";
const d1Args = [
  "d1",
  "execute",
  "vnext-db-staging",
  "--remote",
  "--env",
  "staging",
  "--command",
  "SELECT provider, name, base_url, api_key, model FROM ai_models WHERE enabled = 1 LIMIT 1;",
];

function readEnabledModel() {
  const output = execFileSync(wrangler, d1Args, {
    cwd: "apps/api",
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  const jsonStart = output.indexOf("[");
  if (jsonStart < 0) throw new Error("wrangler output did not contain JSON");
  const payload = JSON.parse(output.slice(jsonStart));
  const model = payload?.[0]?.results?.[0];
  if (!model) throw new Error("No enabled AI model found in staging D1");
  return {
    provider: model.provider,
    name: model.name,
    baseUrl: model.base_url,
    apiKey: model.api_key,
    model: model.model,
  };
}

function endpoint(baseUrl, path) {
  const clean = baseUrl.replace(/\/+$/, "");
  if (path.startsWith("/v1/") && clean.endsWith("/v1")) {
    return `${clean}${path.slice(3)}`;
  }
  return clean.endsWith(path) ? clean : `${clean}${path}`;
}

function schema(targetLocales) {
  return {
    type: "object",
    additionalProperties: false,
    required: targetLocales,
    properties: Object.fromEntries(
      targetLocales.map((locale) => [
        locale,
        {
          type: "object",
          additionalProperties: false,
          required: ["title_template", "content_template"],
          properties: {
            title_template: { type: "string" },
            content_template: { type: "string" },
          },
        },
      ]),
    ),
  };
}

function prompt(targetLocales) {
  const names = {
    "zh-CN": "Simplified Chinese",
    en: "English",
    "zh-TW": "Traditional Chinese",
    ja: "Japanese",
    ko: "Korean",
  };
  const shape = `{${targetLocales
    .map((locale) => `"${locale}":{"title_template":"","content_template":""}`)
    .join(",")}}`;
  return {
    system:
      "You localize notification templates and must return exactly one complete JSON object. The response must include every requested locale key, including the source language. Use only the exact locale keys requested. Do not omit zh-CN. No markdown, code fences, comments, or prose. Preserve #variable_name# placeholders exactly. Do not rename or translate placeholders. Keep wording concise.",
    user: [
      `Locales: ${targetLocales.map((l) => `${l}=${names[l]}`).join(";")}`,
      `You must return all exact top-level keys: ${targetLocales.join(",")}`,
      "Each locale object must contain both string fields: title_template and content_template.",
      "For the source language, still return a complete title_template and content_template instead of omitting it.",
      "Placeholders to preserve exactly if present: #project_name#",
      `Title: ${sourceTitle}`,
      `Content: ${sourceContent}`,
      `Return exactly this JSON shape with real localized strings: ${shape}`,
    ].join("\n"),
  };
}

async function callOpenAiCompatible(model, targetLocales, mode) {
  const { system, user } = prompt(targetLocales);
  const responseFormat =
    mode === "schema"
      ? {
          type: "json_schema",
          json_schema: {
            name: "message_template_localization",
            strict: true,
            schema: schema(targetLocales),
          },
        }
      : { type: "json_object" };
  const response = await fetch(endpoint(model.baseUrl, "/chat/completions"), {
    method: "POST",
    headers: {
      authorization: `Bearer ${model.apiKey}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model: model.model,
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
      temperature: 0,
      max_tokens: targetLocales.length === 1 ? 500 : 5000,
      response_format: responseFormat,
    }),
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    return { ok: false, status: response.status, body };
  }
  return {
    ok: true,
    mode,
    finishReason: body?.choices?.[0]?.finish_reason,
    raw: body?.choices?.[0]?.message?.content ?? "",
  };
}

async function callAnthropic(model, targetLocales, mode) {
  const { system, user } = prompt(targetLocales);
  const requestBody =
    mode === "tool"
      ? {
          model: model.model,
          system,
          messages: [{ role: "user", content: user }],
          temperature: 0,
          max_tokens: targetLocales.length === 1 ? 500 : 5000,
          tools: [
            {
              name: "set_localized_templates",
              description: "Return localized notification templates using exact locale keys.",
              input_schema: schema(targetLocales),
            },
          ],
          tool_choice: { type: "tool", name: "set_localized_templates" },
        }
      : {
          model: model.model,
          system,
          messages: [{ role: "user", content: user }],
          temperature: 0,
          max_tokens: targetLocales.length === 1 ? 500 : 5000,
        };
  const response = await fetch(endpoint(model.baseUrl, "/v1/messages"), {
    method: "POST",
    headers: {
      "x-api-key": model.apiKey,
      "anthropic-version": "2023-06-01",
      "content-type": "application/json",
    },
    body: JSON.stringify(requestBody),
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    return { ok: false, status: response.status, body };
  }
  if (mode === "tool") {
    const tool = body?.content?.find?.(
      (part) => part?.type === "tool_use" && part?.name === "set_localized_templates",
    );
    return { ok: true, mode, raw: JSON.stringify(tool?.input ?? {}) };
  }
  return {
    ok: true,
    mode,
    raw:
      body?.content
        ?.map?.((part) => part?.text)
        .filter(Boolean)
        .join("") ?? "",
  };
}

function parseJson(raw) {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start >= 0 && end > start) {
    const candidate = raw.slice(start, end + 1).replace(/,\s*([}\]])/g, "$1");
    try {
      return JSON.parse(candidate);
    } catch {}
  }
  return null;
}

function inspectResult(raw, targetLocales) {
  const parsed = parseJson(raw);
  if (!parsed) {
    return { parsed: false, rawPreview: raw.slice(0, 500) };
  }
  const root = parsed.items && typeof parsed.items === "object" ? parsed.items : parsed;
  const keys = Object.keys(root);
  const localesStatus = Object.fromEntries(
    targetLocales.map((locale) => {
      const item = root[locale];
      const title = item?.title_template ?? item?.title ?? "";
      const content = item?.content_template ?? item?.content ?? "";
      return [
        locale,
        {
          hasTitle: typeof title === "string" && title.length > 0,
          hasContent: typeof content === "string" && content.length > 0,
          keepsProjectName: `${title}\n${content}`.includes("#project_name#"),
        },
      ];
    }),
  );
  return { parsed: true, keys, localesStatus, rawPreview: raw.slice(0, 500) };
}

async function main() {
  const model = readEnabledModel();
  console.log("model", {
    provider: model.provider,
    name: model.name,
    model: model.model,
    baseUrl: model.baseUrl,
  });

  const calls =
    model.provider === "anthropic"
      ? [() => callAnthropic(model, locales, "tool"), () => callAnthropic(model, locales, "text")]
      : [
          () => callOpenAiCompatible(model, locales, "schema"),
          () => callOpenAiCompatible(model, locales, "json_object"),
        ];

  for (const call of calls) {
    const result = await call();
    if (!result.ok) {
      console.log("call failed", { status: result.status, body: result.body });
      continue;
    }
    console.log("call mode", result.mode, {
      finishReason: result.finishReason,
      rawLength: result.raw.length,
    });
    console.dir(inspectResult(result.raw, locales), { depth: null });
  }

  console.log("single zh-CN check");
  const single =
    model.provider === "anthropic"
      ? await callAnthropic(model, ["zh-CN"], "tool")
      : await callOpenAiCompatible(model, ["zh-CN"], "schema");
  if (!single.ok) {
    console.log("single failed", { status: single.status, body: single.body });
    const fallbackSingle =
      model.provider === "anthropic"
        ? await callAnthropic(model, ["zh-CN"], "text")
        : await callOpenAiCompatible(model, ["zh-CN"], "json_object");
    console.log("single fallback", {
      ok: fallbackSingle.ok,
      mode: fallbackSingle.mode,
      finishReason: fallbackSingle.finishReason,
      rawLength: fallbackSingle.raw?.length,
    });
    if (fallbackSingle.ok) {
      console.dir(inspectResult(fallbackSingle.raw, ["zh-CN"]), { depth: null });
    }
    return;
  }
  console.dir(inspectResult(single.raw, ["zh-CN"]), { depth: null });
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
