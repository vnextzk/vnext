import { useEffect } from "react";
import {
  type SupportedLocale,
  helpPathForLocale,
  rootPathForLocale,
} from "../lib/localized-routes.js";

const SITE_URL = "https://vnext.cc";
const SITE_NAME = "vnext";

type SeoProps = {
  title: string;
  description: string;
  path?: string;
  noindex?: boolean;
  alternatePath?: "/" | "/help" | "/pricing" | "/terms" | "/privacy";
};

export const seoDefaults = {
  title: "vnext | AI Agent Static Site Deployment",
  description:
    "Deploy static websites with AI coding agents, CLI workflows, or browser uploads. Turn local frontend projects into public URLs on vnext.",
};

export const seoPages = {
  home: seoDefaults,
  help: {
    title: "vnext Help Docs | AI Agent and Web Upload Deployment Demos",
    description:
      "Learn how to deploy static websites to vnext with AI coding agents, CLI workflows, and browser-based file uploads.",
  },
  terms: {
    title: "Terms of Service | vnext",
    description:
      "Read the vnext Terms of Service for static website deployment, hosting, accounts, usage limits, and platform responsibilities.",
  },
  privacy: {
    title: "Privacy Policy | vnext",
    description:
      "Read how vnext collects, uses, protects, and processes data for static website deployment and hosting services.",
  },
  pricing: {
    title: "Pricing | vnext",
    description: "Simple, transparent pricing. Scale your static site deployments with vnext Pro.",
  },
} satisfies Record<string, { title: string; description: string }>;

const localizedSeoPages = {
  home: {
    en: seoDefaults,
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
  help: {
    en: seoPages.help,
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
  pricing: {
    en: seoPages.pricing,
    "zh-CN": {
      title: "定价方案 | vnext",
      description: "简单透明的定价。通过 vnext Pro 扩展您的静态网站部署能力。",
    },
    "zh-TW": {
      title: "定價方案 | vnext",
      description: "簡單透明的定價。透過 vnext Pro 擴展您的靜態網站部署能力。",
    },
    ja: {
      title: "料金プラン | vnext",
      description: "シンプルで透明性の高い料金プラン。vnext Pro で静的サイトのデプロイを拡張。",
    },
    ko: {
      title: "요금제 | vnext",
      description: "간단하고 투명한 요금제. vnext Pro로 정적 웹사이트 배포를 확장하세요.",
    },
  },
  terms: {
    en: seoPages.terms,
    "zh-CN": {
      title: "服务条款 | vnext",
      description: "阅读 vnext 静态网站部署、托管、账户、使用限制及平台责任的服务条款。",
    },
    "zh-TW": {
      title: "服務條款 | vnext",
      description: "閱讀 vnext 靜態網站部署、託管、帳戶、使用限制及平台責任的服務條款。",
    },
    ja: {
      title: "利用規約 | vnext",
      description: "vnextの静的サイトデプロイ、ホスティング、アカウント、利用制限に関する規約。",
    },
    ko: {
      title: "서비스 약관 | vnext",
      description: "정적 웹사이트 배포, 호스팅, 계정, 사용 제한 등 vnext 서비스 약관을 확인하세요.",
    },
  },
  privacy: {
    en: seoPages.privacy,
    "zh-CN": {
      title: "隐私政策 | vnext",
      description: "阅读 vnext 如何收集、使用、保护及处理您的静态网站部署与托管服务相关数据。",
    },
    "zh-TW": {
      title: "隱私權政策 | vnext",
      description: "閱讀 vnext 如何收集、使用、保護及處理您的靜態網站部署與託管服務相關資料。",
    },
    ja: {
      title: "プライバシーポリシー | vnext",
      description: "vnextが静的サイトデプロイやホスティングサービスのデータをどのように収集、使用するかについて。",
    },
    ko: {
      title: "개인정보처리방침 | vnext",
      description: "vnext가 정적 사이트 배포 및 호스팅 서비스와 관련된 데이터를 수집하고 처리하는 방법을 확인하세요.",
    },
  },
} satisfies Record<
  "home" | "help" | "pricing" | "terms" | "privacy",
  Record<SupportedLocale, { title: string; description: string }>
>;

export function localizedSeoPage(page: "home" | "help" | "pricing" | "terms" | "privacy", locale: SupportedLocale) {
  return localizedSeoPages[page][locale];
}

export function Seo({ title, description, path = "/", noindex = false, alternatePath }: SeoProps) {
  useEffect(() => {
    const url = new URL(path, SITE_URL).toString();
    document.title = title;
    setMeta("name", "description", description);
    setMeta("name", "robots", noindex ? "noindex,nofollow" : "index,follow");
    setMeta("name", "application-name", SITE_NAME);
    setMeta("property", "og:type", "website");
    setMeta("property", "og:site_name", SITE_NAME);
    setMeta("property", "og:url", url);
    setMeta("property", "og:title", title);
    setMeta("property", "og:description", description);
    setMeta("name", "twitter:card", "summary_large_image");
    setMeta("name", "twitter:title", title);
    setMeta("name", "twitter:description", description);
    setCanonical(url);

    return () => {
      document.title = seoDefaults.title;
      setMeta("name", "description", seoDefaults.description);
      setMeta("name", "robots", "index,follow");
      setMeta("property", "og:url", SITE_URL);
      setMeta("property", "og:title", seoDefaults.title);
      setMeta("property", "og:description", seoDefaults.description);
      setMeta("name", "twitter:title", seoDefaults.title);
      setMeta("name", "twitter:description", seoDefaults.description);
      setCanonical(SITE_URL);
    };
  }, [description, noindex, path, title]);

  useEffect(() => {
    if (noindex || !alternatePath) {
      clearAlternateLinks();
      return;
    }

    setAlternateLinks(alternatePath);
    return clearAlternateLinks;
  }, [alternatePath, noindex]);

  return null;
}

function setCanonical(href: string) {
  let link = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!link) {
    link = document.createElement("link");
    link.rel = "canonical";
    document.head.appendChild(link);
  }
  link.href = href;
}

function setMeta(attribute: "name" | "property", key: string, content: string) {
  let meta = document.querySelector<HTMLMetaElement>(`meta[${attribute}="${key}"]`);
  if (!meta) {
    meta = document.createElement("meta");
    meta.setAttribute(attribute, key);
    document.head.appendChild(meta);
  }
  meta.content = content;
}

function setAlternateLinks(path: "/" | "/help" | "/pricing" | "/terms" | "/privacy") {
  clearAlternateLinks();
  const getPath = (locale: SupportedLocale) => {
    if (path === "/") return rootPathForLocale(locale);
    if (path === "/help") return helpPathForLocale(locale);
    // for /pricing or future paths
    return `/${locale}${path}`;
  };

  const links = [
    { hreflang: "x-default", href: path },
    { hreflang: "en", href: getPath("en") },
    { hreflang: "zh-CN", href: getPath("zh-CN") },
    { hreflang: "zh-TW", href: getPath("zh-TW") },
    { hreflang: "ja", href: getPath("ja") },
    { hreflang: "ko", href: getPath("ko") },
  ];

  for (const item of links) {
    const link = document.createElement("link");
    link.rel = "alternate";
    link.hreflang = item.hreflang;
    link.href = new URL(item.href, SITE_URL).toString();
    link.dataset.vnextAlternate = "true";
    document.head.appendChild(link);
  }
}

function clearAlternateLinks() {
  for (const link of document.querySelectorAll('link[data-vnext-alternate="true"]')) {
    link.remove();
  }
}
