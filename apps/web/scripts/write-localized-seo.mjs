import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));
const distDir = join(root, "..", "dist");
const siteUrl = "https://vnext.cc";

const pages = {
  home: {
    alternatePath: "/",
    routes: {
      en: "/en/",
      "zh-CN": "/zh-CN/",
      "zh-TW": "/zh-TW/",
      ja: "/ja/",
      ko: "/ko/",
    },
    seo: {
      en: {
        title: "vnext | AI Agent Static Site Deployment",
        description:
          "Deploy static websites with AI coding agents, CLI workflows, or browser uploads. Turn local frontend projects into public URLs on vnext.",
      },
      "zh-CN": {
        title: "vnext | AI Coding Agent 静态网站部署",
        description:
          "通过 AI Coding Agent、CLI 工作流或浏览器上传部署静态网站，将本地前端项目变成可公开访问的 URL。",
      },
      "zh-TW": {
        title: "vnext | AI Coding Agent 靜態網站部署",
        description:
          "透過 AI Coding Agent、CLI 工作流程或瀏覽器上傳部署靜態網站，將本機前端專案變成可公開存取的 URL。",
      },
      ja: {
        title: "vnext | AI Coding Agent による静的サイトデプロイ",
        description:
          "AI Coding Agent、CLI ワークフロー、ブラウザアップロードで静的サイトをデプロイし、ローカルのフロントエンドプロジェクトを公開 URL にします。",
      },
      ko: {
        title: "vnext | AI Coding Agent 정적 사이트 배포",
        description:
          "AI Coding Agent, CLI 워크플로 또는 브라우저 업로드로 정적 웹사이트를 배포하고 로컬 프런트엔드 프로젝트를 공개 URL로 전환합니다.",
      },
    },
  },
  help: {
    alternatePath: "/help",
    routes: {
      en: "/en/help",
      "zh-CN": "/zh-CN/help",
      "zh-TW": "/zh-TW/help",
      ja: "/ja/help",
      ko: "/ko/help",
    },
    seo: {
      en: {
        title: "vnext Help Docs | AI Agent and Web Upload Deployment Demos",
        description:
          "Learn how to deploy static websites to vnext with AI coding agents, CLI workflows, and browser-based file uploads.",
      },
      "zh-CN": {
        title: "vnext 帮助文档 | AI Agent 与 Web 上传部署演示",
        description:
          "了解如何通过 AI Coding Agent、CLI 工作流和浏览器文件上传，将静态网站部署到 vnext。",
      },
      "zh-TW": {
        title: "vnext 說明文件 | AI Agent 與 Web 上傳部署演示",
        description:
          "了解如何透過 AI Coding Agent、CLI 工作流程和瀏覽器檔案上傳，將靜態網站部署到 vnext。",
      },
      ja: {
        title: "vnext ヘルプ | AI Agent と Web アップロードのデプロイデモ",
        description:
          "AI Coding Agent、CLI ワークフロー、ブラウザからのファイルアップロードで静的サイトを vnext にデプロイする方法を確認できます。",
      },
      ko: {
        title: "vnext 도움말 | AI Agent 및 Web 업로드 배포 데모",
        description:
          "AI Coding Agent, CLI 워크플로, 브라우저 파일 업로드로 정적 웹사이트를 vnext에 배포하는 방법을 확인하세요.",
      },
    },
  },
};

const baseHtml = await readFile(join(distDir, "index.html"), "utf8");

for (const page of Object.values(pages)) {
  for (const [locale, route] of Object.entries(page.routes)) {
    const seo = page.seo[locale];
    const html = renderHtml(baseHtml, {
      ...seo,
      canonical: `${siteUrl}${route}`,
      alternates: alternateLinks(page.alternatePath, page.routes),
    });
    const file = join(distDir, route.replace(/^\//, ""), "index.html");
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, html);
  }
}

function renderHtml(html, { title, description, canonical, alternates }) {
  return html
    .replace(/<title>.*?<\/title>/, `<title>${escapeHtml(title)}</title>`)
    .replace(
      /<meta\s+name="description"\s+content="[^"]*"\s*\/>/,
      `<meta name="description" content="${escapeAttribute(description)}" />`,
    )
    .replace(
      /<link\s+rel="canonical"\s+href="[^"]*"\s*\/>/,
      `<link rel="canonical" href="${canonical}" />`,
    )
    .replace(
      /<meta\s+property="og:url"\s+content="[^"]*"\s*\/>/,
      `<meta property="og:url" content="${canonical}" />`,
    )
    .replace(
      /<meta\s+property="og:title"\s+content="[^"]*"\s*\/>/,
      `<meta property="og:title" content="${escapeAttribute(title)}" />`,
    )
    .replace(
      /<meta\s+property="og:description"\s+content="[^"]*"\s*\/>/,
      `<meta property="og:description" content="${escapeAttribute(description)}" />`,
    )
    .replace(
      /<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/>/,
      `<meta name="twitter:title" content="${escapeAttribute(title)}" />`,
    )
    .replace(
      /<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/>/,
      `<meta name="twitter:description" content="${escapeAttribute(description)}" />`,
    )
    .replace(/"description":\s*"[^"]*"/, `"description": ${JSON.stringify(description)}`)
    .replace("</head>", `${alternates}\n  </head>`);
}

function alternateLinks(defaultPath, routes) {
  const links = [`<link rel="alternate" hreflang="x-default" href="${siteUrl}${defaultPath}" />`];
  for (const [locale, route] of Object.entries(routes)) {
    links.push(`<link rel="alternate" hreflang="${locale}" href="${siteUrl}${route}" />`);
  }
  return links.map((link) => `    ${link}`).join("\n");
}

function escapeHtml(value) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function escapeAttribute(value) {
  return escapeHtml(value).replace(/"/g, "&quot;");
}
