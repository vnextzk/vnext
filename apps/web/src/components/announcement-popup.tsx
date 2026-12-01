import { ArrowRight, Megaphone, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { apiGet } from "../lib/api.js";

const READ_ANNOUNCEMENTS_KEY = "vnext_read_announcements";

type Announcement = {
  id: string;
  title: string;
  content: string;
  level: "info" | "warning" | "critical";
  published_at: string | null;
};

type ActiveAnnouncementsResponse = {
  announcement: Announcement | null;
  announcements?: Announcement[];
};

function readAnnouncementIds() {
  try {
    const parsed = JSON.parse(localStorage.getItem(READ_ANNOUNCEMENTS_KEY) ?? "[]");
    const ids = Array.isArray(parsed) ? parsed.filter((id) => typeof id === "string") : [];
    return new Set<string>(ids);
  } catch {
    return new Set<string>();
  }
}

function writeAnnouncementIds(ids: Set<string>) {
  localStorage.setItem(READ_ANNOUNCEMENTS_KEY, JSON.stringify(Array.from(ids)));
}

function firstUnreadAnnouncement(announcements: Announcement[]) {
  const readIds = readAnnouncementIds();
  return announcements.find((announcement) => !readIds.has(announcement.id)) ?? null;
}

export function AnnouncementPopup() {
  const { t, i18n } = useTranslation();
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [announcement, setAnnouncement] = useState<Announcement | null>(null);
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    let mounted = true;
    apiGet<ActiveAnnouncementsResponse>(
      `/api/announcements/active?locale=${encodeURIComponent(i18n.language)}`,
    )
      .then((data) => {
        if (!mounted) return;
        const candidates = data.announcements ?? (data.announcement ? [data.announcement] : []);
        setAnnouncements(candidates);
        setAnnouncement(firstUnreadAnnouncement(candidates));
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [i18n.language]);

  const markRead = () => {
    if (!announcement || closing) return;
    setClosing(true);
    try {
      const readIds = readAnnouncementIds();
      readIds.add(announcement.id);
      writeAnnouncementIds(readIds);
      setAnnouncement(
        announcements.find((candidate) => candidate.id !== announcement.id && !readIds.has(candidate.id)) ??
          null,
      );
    } catch {
      toast.error(t("dashboard.announcement.error"));
    } finally {
      setClosing(false);
    }
  };

  if (!announcement) return null;

  const levelClass = {
    info: "border-border bg-card text-foreground",
    warning: "border-border bg-card text-foreground",
    critical: "border-destructive/25 bg-card text-foreground",
  }[announcement.level];
  const iconClass = {
    info: "text-muted-foreground",
    warning: "text-muted-foreground",
    critical: "text-destructive",
  }[announcement.level];
  const dotClass = {
    info: "bg-plasma",
    warning: "bg-[oklch(0.72_0.16_75)]",
    critical: "bg-destructive",
  }[announcement.level];

  return (
    <aside
      className={`fixed right-5 top-20 z-50 w-[min(calc(100vw-2rem),420px)] rounded-xl border p-4 shadow-[0_18px_50px_-28px_rgba(0,0,0,0.5),0_2px_8px_-6px_rgba(0,0,0,0.25)] animate-in fade-in slide-in-from-top-2 ${levelClass}`}
      aria-live="polite"
    >
      <div className="flex items-start gap-3">
        <div
          className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border bg-muted/30 ${iconClass}`}
        >
          <Megaphone className="h-3.5 w-3.5" strokeWidth={2} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <h2 className="text-[13.5px] font-medium tracking-tight text-foreground">
              {announcement.title}
            </h2>
            <button
              type="button"
              onClick={markRead}
              disabled={closing}
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-muted-foreground transition hover:bg-accent hover:text-foreground disabled:opacity-50"
              aria-label={t("dashboard.announcement.close")}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground">
            {announcement.content}
          </p>
          <div className="mt-3 flex items-center justify-between">
            <span
              className={`-ml-[30px] h-1.5 w-1.5 rounded-full live-dot ${dotClass}`}
              style={{
                boxShadow:
                  announcement.level === "info"
                    ? "0 0 8px var(--plasma)"
                    : announcement.level === "critical"
                      ? "0 0 8px var(--destructive)"
                      : "0 0 8px oklch(0.72 0.16 75)",
              }}
              aria-hidden="true"
            />
            <button
              type="button"
              onClick={markRead}
              disabled={closing}
              className="group inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.12em] text-muted-foreground transition hover:text-foreground disabled:opacity-50"
            >
              {!closing && (
                <ArrowRight className="h-3 w-3 transition-transform duration-200 group-hover:translate-x-0.5" />
              )}
              {closing ? t("dashboard.announcement.processing") : t("dashboard.announcement.read")}
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
}
