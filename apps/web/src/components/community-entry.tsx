import { MessageCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { apiGet } from "../lib/api.js";
import { normalizeLocale } from "../lib/localized-routes.js";

type CommunityEntryResponse = {
  discord_invite_url: string | null;
  qq_group_url: string | null;
};

export function CommunityEntrySection() {
  const { t } = useTranslation();

  return (
    <section className="mx-auto w-full max-w-7xl px-6 pb-16">
      <div className="rounded-xl border border-border bg-card/70 p-5 shadow-sm backdrop-blur">
        <div className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border bg-background/70 text-plasma">
              <MessageCircle className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold tracking-tight text-foreground">
                {t("community.heading")}
              </h2>
              <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted-foreground">
                {t("community.desc")}
              </p>
            </div>
          </div>
          <CommunityJoinButton />
        </div>
      </div>
    </section>
  );
}

export function CommunityEntryCompact() {
  return <CommunityJoinButton compact />;
}

function CommunityJoinButton({ compact }: { compact?: boolean }) {
  const { i18n, t } = useTranslation();
  const [entry, setEntry] = useState<CommunityEntryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const locale = normalizeLocale(i18n.resolvedLanguage || i18n.language);
  const isSimplifiedChinese = locale === "zh-CN";
  const url = isSimplifiedChinese ? entry?.qq_group_url : entry?.discord_invite_url;
  const label = isSimplifiedChinese ? t("community.joinQqGroup") : t("community.joinDiscord");

  useEffect(() => {
    apiGet<CommunityEntryResponse>("/api/community-entry")
      .then((data) => setEntry(data))
      .catch(() => setEntry(null))
      .finally(() => setLoading(false));
  }, []);

  const handleClick = () => {
    if (url) {
      window.open(url, "_blank", "noopener,noreferrer");
    }
  };

  if (loading) {
    if (compact) {
      return <div className="h-8 w-[104px] shrink-0 rounded-lg bg-plasma/10 animate-pulse" />;
    }
    return <div className="h-10 w-[132px] shrink-0 rounded-lg bg-plasma/20 animate-pulse" />;
  }

  if (!url) return null;

  if (compact) {
    return (
      <button
        type="button"
        onClick={handleClick}
        className="group inline-flex h-8 shrink-0 items-center gap-2 rounded-lg border border-plasma/30 bg-plasma/[0.04] px-3 text-[11px] font-medium text-plasma transition-all hover:border-plasma/50 hover:bg-plasma/[0.08] active:translate-y-0"
      >
        <span className="flex h-5 w-5 items-center justify-center rounded-md border border-plasma/25 bg-plasma/10 text-plasma transition-colors group-hover:border-plasma/40 group-hover:bg-plasma/20">
          <MessageCircle className="h-3 w-3" />
        </span>
        <span>{label}</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      className="inline-flex h-10 shrink-0 items-center gap-2 rounded-lg bg-plasma px-4 text-sm font-medium text-white transition-all duration-[220ms] ease-[cubic-bezier(0.16,1,0.3,1)] hover:-translate-y-[1px] hover:brightness-110 active:translate-y-0 active:scale-[.985]"
    >
      <MessageCircle className="h-4 w-4" />
      {label}
    </button>
  );
}
