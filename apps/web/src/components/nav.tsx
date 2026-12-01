import { Bell, Inbox, LogOut, User } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Avatar, AvatarFallback } from "../components/ui/avatar.js";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "../components/ui/dropdown-menu.js";
import { apiGet } from "../lib/api.js";
import { useAuth } from "../lib/auth.js";
import { relativeMessageTime } from "../lib/format.js";
import {
  localeFromPathname,
  rootPathForLocale,
  stripLocaleFromPathname,
} from "../lib/localized-routes.js";
import { LanguageSwitcher } from "./language-switcher.js";
import { ThemeToggle } from "./theme-toggle.js";

type NavMessage = {
  id: string;
  title: string;
  content: string;
  type: "admin" | "system";
  level: "info" | "warning" | "critical";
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

export function Nav({ hideNavItems }: { hideNavItems?: "signin" | "signup" }) {
  const { t, i18n } = useTranslation();
  const { user, loading, setUser } = useAuth();
  const [unreadCount, setUnreadCount] = useState(0);
  const [messages, setMessages] = useState<NavMessage[]>([]);
  const navigate = useNavigate();
  const location = useLocation();
  const currentLocale = localeFromPathname(location.pathname);
  const publicPath = stripLocaleFromPathname(location.pathname);
  const isLanding = publicPath === "/";
  const homePath = currentLocale ? rootPathForLocale(currentLocale) : "/";
  const helpPath = currentLocale ? `/${currentLocale}/help` : "/help";
  const pricingPath = currentLocale ? `/${currentLocale}/pricing` : "/pricing";
  const navLinkClass =
    "flex h-8 items-center rounded-md px-3 font-mono text-xs font-medium text-muted-foreground transition-colors hover:bg-foreground/[0.045] hover:text-foreground dark:hover:bg-white/[0.06]";
  const primaryLinkClass =
    "flex h-8 items-center rounded-md bg-plasma px-3 font-mono text-xs font-medium text-white shadow-[0_8px_22px_-16px_var(--plasma)] transition-[background,filter,transform] hover:-translate-y-px hover:brightness-110 active:translate-y-0";

  const logout = async () => {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch {}
    setUser(null);
    navigate(homePath);
  };

  useEffect(() => {
    if (!user) {
      setUnreadCount(0);
      setMessages([]);
      return;
    }
    let mounted = true;
    const load = () =>
      Promise.all([
        apiGet<{ unread_count: number }>("/api/messages/unread-count"),
        apiGet<{ items: NavMessage[] }>("/api/messages?page=1&page_size=3&unread=true"),
      ])
        .then(([countData, messageData]) => {
          if (!mounted) return;
          setUnreadCount(countData.unread_count);
          setMessages(messageData.items);
        })
        .catch(() => {});
    load();
    i18n.on("languageChanged", load);
    const timer = window.setInterval(load, 60_000);
    return () => {
      mounted = false;
      i18n.off("languageChanged", load);
      window.clearInterval(timer);
    };
  }, [user, i18n]);

  return (
    <header className={isLanding ? "fixed inset-x-0 top-0 z-40" : "sticky top-0 z-40"}>
      <div className="mx-auto max-w-7xl px-6 h-14 flex items-center justify-between">
        <Link to={homePath} className="group">
          <span className="font-mono text-base font-medium tracking-[-0.04em]">
            vnext<span className="text-plasma">.</span>
          </span>
        </Link>

        <div className="flex items-center gap-2">
          <Link to={pricingPath} className={navLinkClass}>
            {t("nav.pricing", "Pricing")}
          </Link>
          <Link to={helpPath} className={navLinkClass}>
            {t("nav.helpDocs")}
          </Link>
          <div className="flex items-center gap-1.5">
            <ThemeToggle />
            <LanguageSwitcher />
          </div>
          {loading ? (
            <div className="h-9 w-9 rounded-full bg-border/50 animate-pulse" />
          ) : user ? (
            <>
              {isLanding && (
                <Link to="/dashboard" className={navLinkClass}>
                  {t("nav.dashboard")}
                </Link>
              )}
              <DropdownMenu>
                <DropdownMenuTrigger
                  className="relative inline-flex h-9 items-center gap-1.5 rounded-md border border-transparent px-2.5 font-mono text-[11px] text-muted-foreground transition hover:border-border hover:bg-foreground/[0.035] hover:text-foreground dark:hover:bg-white/[0.06]"
                  aria-label={t("nav.messages")}
                >
                  <Bell className="h-4 w-4" />
                  {unreadCount > 0 && (
                    <span className="min-w-4 rounded-full bg-plasma px-1.5 py-0.5 text-center text-[9px] leading-none text-white shadow-[0_0_14px_-6px_var(--plasma)]">
                      {unreadCount > 99 ? "99+" : unreadCount}
                    </span>
                  )}
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-80 p-0">
                  <div className="border-b border-border px-4 py-3">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <div className="text-sm font-medium text-foreground">
                          {t("nav.messages")}
                        </div>
                        <div className="mt-0.5 text-[12px] text-muted-foreground">
                          {unreadCount > 0
                            ? t("nav.unreadMessages", { count: unreadCount })
                            : t("nav.noUnreadMessages")}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => navigate("/messages")}
                        className="rounded-md border border-border px-2.5 py-1.5 text-[12px] text-muted-foreground transition hover:bg-accent hover:text-foreground"
                      >
                        {t("nav.viewAll")}
                      </button>
                    </div>
                  </div>
                  <div className="max-h-80 overflow-y-auto p-2">
                    {messages.length === 0 ? (
                      <div className="flex flex-col items-center justify-center px-4 py-8 text-center">
                        <Inbox className="h-6 w-6 text-muted-foreground/70" />
                        <div className="mt-3 text-sm text-foreground">{t("nav.noMessages")}</div>
                        <div className="mt-1 text-[12px] text-muted-foreground">
                          {t("nav.newMessagesHint")}
                        </div>
                      </div>
                    ) : (
                      messages.map((message) => (
                        <button
                          key={message.id}
                          type="button"
                          onClick={() => navigate("/messages")}
                          className="block w-full rounded-md px-3 py-2.5 text-left transition hover:bg-accent"
                        >
                          <div className="flex items-start gap-2.5">
                            <span
                              className={`mt-1.5 h-1.5 w-1.5 rounded-full ${
                                message.readAt ? "bg-muted-foreground/30" : "bg-plasma"
                              }`}
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-3">
                                <span className="truncate text-[13px] font-medium text-foreground">
                                  {getLocalizedText(message.title, i18n.language)}
                                </span>
                                <span className="shrink-0 text-[11px] text-muted-foreground">
                                  {relativeMessageTime(message.sentAt ?? message.createdAt)}
                                </span>
                              </div>
                              <div className="mt-1 line-clamp-2 text-[12px] leading-relaxed text-muted-foreground">
                                {getLocalizedText(message.content, i18n.language)}
                              </div>
                              <div className="mt-2 font-mono text-[10px] text-muted-foreground/70">
                                {t(`nav.typeLabels.${message.type}`)}
                              </div>
                            </div>
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                </DropdownMenuContent>
              </DropdownMenu>
              <DropdownMenu>
                <DropdownMenuTrigger>
                  <Avatar className="h-9 w-9 cursor-pointer border border-plasma/30">
                    <AvatarFallback className="bg-plasma/20 text-plasma text-xs font-semibold">
                      {user.username[0].toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-44">
                  <DropdownMenuItem onClick={() => navigate("/account")}>
                    <User className="h-4 w-4 mr-2" />
                    {t("nav.accountInfo")}
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={logout}>
                    <LogOut className="h-4 w-4 mr-2" />
                    {t("nav.logout")}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </>
          ) : (
            <>
              {hideNavItems !== "signin" && (
                <Link to="/login" className={`${navLinkClass} ml-1`}>
                  {t("nav.login")}
                </Link>
              )}
              {hideNavItems !== "signup" && (
                <Link to="/login?view=signup" className={`${primaryLinkClass} ml-1`}>
                  {t("nav.signup")}
                </Link>
              )}
            </>
          )}
        </div>
      </div>
    </header>
  );
}
