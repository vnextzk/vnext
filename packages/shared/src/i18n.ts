export type Locale = "zh-CN" | "en" | "zh-TW" | "ja" | "ko";

export const ALL_LOCALES: Locale[] = ["zh-CN", "en", "zh-TW", "ja", "ko"];

export type LocalizedText = Record<string, string>;

/** Return the value for the given locale, or null if not set. No fallback. */
export function localizedValue(
  value: string | LocalizedText | null | undefined,
  locale: string,
): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "string") return value;
  return value[locale] || null;
}
