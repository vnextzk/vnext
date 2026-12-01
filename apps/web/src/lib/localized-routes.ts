export const SUPPORTED_LOCALES = ["en", "zh-CN", "zh-TW", "ja", "ko"] as const;

export type SupportedLocale = (typeof SUPPORTED_LOCALES)[number];

export const DEFAULT_LOCALE: SupportedLocale = "en";
export const LOCALE_STORAGE_KEY = "vnext_locale";

const PUBLIC_LOCALIZED_PATHS = new Set(["/", "/help", "/pricing", "/terms", "/privacy"]);

export function normalizeLocale(value: string | null | undefined): SupportedLocale | null {
  if (!value) return null;
  const normalized = value.trim().replace(/_/g, "-");
  if ((SUPPORTED_LOCALES as readonly string[]).includes(normalized)) {
    return normalized as SupportedLocale;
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

export function localeFromPathname(pathname: string): SupportedLocale | null {
  const segment = pathname.split("/").filter(Boolean)[0];
  return normalizeLocale(segment);
}

export function stripLocaleFromPathname(pathname: string) {
  const parts = pathname.split("/").filter(Boolean);
  if (!normalizeLocale(parts[0])) {
    return pathname || "/";
  }
  const stripped = `/${parts.slice(1).join("/")}`;
  return stripped === "/" ? "/" : stripped.replace(/\/$/, "") || "/";
}

export function isLocalizedPublicPath(pathname: string) {
  return PUBLIC_LOCALIZED_PATHS.has(stripLocaleFromPathname(pathname));
}

export function isDefaultPublicPath(pathname: string) {
  return !localeFromPathname(pathname) && PUBLIC_LOCALIZED_PATHS.has(pathname || "/");
}

export function localeFromNavigator(languages: readonly string[]) {
  for (const language of languages) {
    const locale = normalizeLocale(language);
    if (locale) return locale;
  }
  return DEFAULT_LOCALE;
}

export function localizedPath(locale: SupportedLocale, pathname: string) {
  const cleanPath = stripLocaleFromPathname(pathname);
  if (!PUBLIC_LOCALIZED_PATHS.has(cleanPath)) {
    return pathname;
  }
  return cleanPath === "/" ? `/${locale}/` : `/${locale}${cleanPath}`;
}

export function rootPathForLocale(locale: SupportedLocale) {
  return `/${locale}/`;
}

export function helpPathForLocale(locale: SupportedLocale) {
  return `/${locale}/help`;
}
