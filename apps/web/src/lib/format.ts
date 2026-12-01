import i18n from "../i18n/index.js";

const t = (key: string, opts?: Record<string, unknown>) => i18n.t(key, opts);

export function relativeTime(
  dateStr: string | null | undefined,
  neverKey = "common.never",
): string {
  if (!dateStr) return t(neverKey);
  const ms = Date.now() - new Date(dateStr).getTime();
  const sec = Math.floor(ms / 1000);
  if (sec < 60) return t("common.time.secondsAgo", { count: sec });
  const min = Math.floor(sec / 60);
  if (min < 60) return t("common.time.minutesAgo", { count: min });
  const hr = Math.floor(min / 60);
  if (hr < 24) return t("common.time.hoursAgo", { count: hr });
  const day = Math.floor(hr / 24);
  return t("common.time.daysAgo", { count: day });
}

export function relativeMessageTime(value: string | null): string {
  if (!value) return t("common.time.justNow");
  const ms = Date.now() - new Date(value).getTime();
  const min = Math.floor(ms / 60_000);
  if (min < 1) return t("common.time.justNow");
  if (min < 60) return t("common.time.minutesAgo", { count: min });
  const hr = Math.floor(min / 60);
  if (hr < 24) return t("common.time.hoursAgo", { count: hr });
  return t("common.time.daysAgo", { count: Math.floor(hr / 24) });
}

export function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${Number.parseFloat((bytes / k ** i).toFixed(1))} ${sizes[i]}`;
}

export function formatDate(dateStr: string | null | undefined): string {
  if (!dateStr) return "—";
  return new Date(dateStr).toLocaleDateString(i18n.language);
}

export function formatDateTime(dateStr: string | null | undefined): string {
  if (!dateStr) return "—";
  return new Date(dateStr).toLocaleString(i18n.language);
}
