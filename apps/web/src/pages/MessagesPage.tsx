import { CheckCheck, Inbox, Loader2, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Breadcrumbs } from "../components/breadcrumbs.js";
import { Nav } from "../components/nav.js";
import { SiteFooter } from "../components/site-footer.js";
import { apiDel, apiGet, apiPost } from "../lib/api.js";
import { relativeMessageTime } from "../lib/format.js";

type MessageItem = {
  id: string;
  title: string;
  content: string;
  type: "admin" | "operation" | "billing" | "system";
  level: "info" | "warning" | "critical";
  source: string;
  sentAt: string | null;
  createdAt: string;
  readAt: string | null;
};

// 解析多语言内容，根据当前语言返回对应文本
function getLocalizedText(text: string, lang: string): string {
  // 如果不是 JSON 格式，直接返回
  if (!text.startsWith("{")) {
    return text;
  }
  try {
    const parsed = JSON.parse(text);
    if (typeof parsed === "object" && parsed !== null) {
      // 标准化语言代码：提取前两个字符进行匹配
      const normalizeLang = (l: string) => l.toLowerCase().split("-")[0].split("_")[0];
      const normalizedLang = normalizeLang(lang);

      // 尝试精确匹配（非空值）
      if (parsed[lang]?.trim()) return parsed[lang];

      // 尝试标准化匹配（如 "en" 匹配 "en-US"），跳过空值
      for (const key of Object.keys(parsed)) {
        if (normalizeLang(key) === normalizedLang && parsed[key] && parsed[key].trim()) {
          return parsed[key];
        }
      }

      // 回退策略：优先英文，再中文，最后返回第一个非空值
      if (parsed.en?.trim()) return parsed.en;
      if (parsed["en-US"]?.trim()) return parsed["en-US"];
      if (parsed["zh-CN"]?.trim()) return parsed["zh-CN"];
      for (const value of Object.values(parsed)) {
        if (value && typeof value === "string" && value.trim()) return value;
      }
      return text;
    }
  } catch {
    // JSON 解析失败，返回原文
  }
  return text;
}

function levelClass(level: MessageItem["level"]) {
  if (level === "critical") return "border-l-destructive/60";
  if (level === "warning") return "border-l-[oklch(0.72_0.16_75)]/70";
  return "border-l-plasma/55";
}

function levelDotClass(level: MessageItem["level"]) {
  if (level === "critical") return "bg-destructive/80";
  if (level === "warning") return "bg-[oklch(0.72_0.16_75)]";
  return "bg-plasma";
}

export function MessagesPage() {
  const { t, i18n } = useTranslation();
  const [items, setItems] = useState<MessageItem[]>([]);
  const [total, setTotal] = useState(0);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [readingAll, setReadingAll] = useState(false);
  const [readingIds, setReadingIds] = useState<string[]>([]);
  const [deletingIds, setDeletingIds] = useState<string[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiGet<{ items: MessageItem[]; total: number }>(
        `/api/messages?page=1&page_size=50${unreadOnly ? "&unread=true" : ""}`,
      );
      setItems(data.items);
      setTotal(data.total);
    } catch {
      toast.error(t("messages.toast.loadFailed"));
    } finally {
      setLoading(false);
    }
  }, [unreadOnly, t]);

  useEffect(() => {
    load();
    i18n.on("languageChanged", load);
    return () => {
      i18n.off("languageChanged", load);
    };
  }, [i18n, load]);

  const markRead = async (messageId: string) => {
    setReadingIds((prev) => [...new Set([...prev, messageId])]);
    try {
      await apiPost(`/api/messages/${messageId}/read`, {});
      setItems((prev) =>
        prev.map((item) =>
          item.id === messageId ? { ...item, readAt: new Date().toISOString() } : item,
        ),
      );
    } catch {
      toast.error(t("messages.toast.markReadFailed"));
    } finally {
      setReadingIds((prev) => prev.filter((id) => id !== messageId));
    }
  };

  const readAll = async () => {
    setReadingAll(true);
    try {
      await apiPost("/api/messages/read-all", {});
      setItems((prev) => prev.map((item) => ({ ...item, readAt: new Date().toISOString() })));
      toast.success(t("messages.toast.markedAllRead"));
    } catch {
      toast.error(t("messages.toast.operationFailed"));
    } finally {
      setReadingAll(false);
    }
  };

  const remove = async (messageId: string) => {
    setDeletingIds((prev) => [...new Set([...prev, messageId])]);
    try {
      await apiDel(`/api/messages/${messageId}`);
      setItems((prev) => prev.filter((item) => item.id !== messageId));
      setTotal((prev) => Math.max(0, prev - 1));
    } catch {
      toast.error(t("messages.toast.deleteFailed"));
    } finally {
      setDeletingIds((prev) => prev.filter((id) => id !== messageId));
    }
  };

  const typeLabel: Record<MessageItem["type"], string> = {
    admin: t("nav.typeLabels.admin"),
    operation: t("nav.typeLabels.operation"),
    billing: t("nav.typeLabels.billing"),
    system: t("nav.typeLabels.system"),
  };

  return (
    <div className="min-h-screen bg-background text-foreground relative">
      <div className="fixed inset-0 bg-microdots pointer-events-none" />
      <div className="fixed inset-0 cockpit-vignette pointer-events-none" />
      <div className="relative min-h-screen flex flex-col">
        <Nav />

        <main className="mx-auto max-w-7xl w-full px-6 flex-1 pb-16 pt-8">
          <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <div className="mb-3">
                <Breadcrumbs
                  items={[
                    { label: t("nav.dashboard"), to: "/dashboard" },
                    { label: t("dashboard.breadcrumb.projectList"), to: "/dashboard" },
                    { label: t("messages.breadcrumb.messages") },
                  ]}
                />
              </div>
              <h1 className="text-2xl font-semibold tracking-tight">{t("messages.title")}</h1>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setUnreadOnly((value) => !value)}
                className={`h-9 rounded-md border px-3 text-[13px] transition ${
                  unreadOnly
                    ? "border-foreground bg-foreground text-background"
                    : "border-border bg-card text-muted-foreground hover:text-foreground"
                }`}
              >
                {t("messages.unreadOnly")}
              </button>
              <button
                type="button"
                onClick={readAll}
                disabled={readingAll}
                className="inline-flex h-9 items-center gap-2 rounded-md border border-border bg-card px-3 text-[13px] text-muted-foreground transition hover:text-foreground disabled:opacity-50"
              >
                {readingAll ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <CheckCheck className="h-3.5 w-3.5" />
                )}
                {readingAll ? t("messages.processing") : t("messages.markAllRead")}
              </button>
            </div>
          </div>

          <section className="mx-auto max-w-5xl space-y-3">
            {loading ? (
              ["first", "second", "third"].map((skeletonId) => (
                <div
                  key={skeletonId}
                  className="h-28 animate-pulse rounded-xl border border-border bg-card"
                />
              ))
            ) : items.length === 0 ? (
              <div className="flex min-h-72 flex-col items-center justify-center rounded-xl border border-border bg-card text-center">
                <Inbox className="h-8 w-8 text-muted-foreground" />
                <h2 className="mt-4 text-sm font-medium">{t("messages.empty")}</h2>
                <p className="mt-1 text-[13px] text-muted-foreground">
                  {t("messages.total", { count: total })}
                </p>
              </div>
            ) : (
              items.map((item) => (
                <MessageCard
                  key={item.id}
                  item={item}
                  markRead={markRead}
                  remove={remove}
                  isReading={readingIds.includes(item.id)}
                  isDeleting={deletingIds.includes(item.id)}
                  typeLabel={typeLabel}
                />
              ))
            )}
          </section>
        </main>
        <SiteFooter />
      </div>
    </div>
  );
}

function MessageCard({
  item,
  markRead,
  remove,
  isReading,
  isDeleting,
  typeLabel,
}: {
  item: MessageItem;
  markRead: (messageId: string) => void;
  remove: (messageId: string) => void;
  isReading: boolean;
  isDeleting: boolean;
  typeLabel: Record<MessageItem["type"], string>;
}) {
  const { t, i18n } = useTranslation();

  return (
    <article
      className={`rounded-xl border border-l-2 border-border bg-card/90 p-4 transition hover:border-foreground/12 hover:bg-card ${levelClass(item.level)} ${
        item.readAt ? "opacity-78" : "shadow-[0_14px_36px_-32px_rgba(0,0,0,0.45)]"
      }`}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                item.readAt ? "bg-muted-foreground/30" : levelDotClass(item.level)
              }`}
            />
            <span className="rounded-full border border-border bg-background/45 px-2 py-0.5 font-mono text-[10px] tracking-[0.08em] text-muted-foreground">
              {typeLabel[item.type]}
            </span>
            <time className="text-[12px] text-muted-foreground">
              {relativeMessageTime(item.sentAt ?? item.createdAt)}
            </time>
          </div>
          <h2 className="mt-3 text-sm font-semibold tracking-tight">
            {getLocalizedText(item.title, i18n.language)}
          </h2>
          <p className="mt-2 whitespace-pre-wrap text-[13px] leading-relaxed text-muted-foreground">
            {getLocalizedText(item.content, i18n.language)}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {!item.readAt && (
            <button
              type="button"
              onClick={() => markRead(item.id)}
              disabled={isReading || isDeleting}
              className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition hover:bg-accent/60 hover:text-foreground disabled:opacity-50"
              aria-label={t("messages.markRead")}
            >
              {isReading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <CheckCheck className="h-4 w-4" />
              )}
            </button>
          )}
          <button
            type="button"
            onClick={() => remove(item.id)}
            disabled={isDeleting || isReading}
            className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground/75 transition hover:bg-accent/60 hover:text-foreground disabled:opacity-50"
            aria-label={t("messages.deleteMessage")}
          >
            {isDeleting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Trash2 className="h-4 w-4" />
            )}
          </button>
        </div>
      </div>
    </article>
  );
}
