import { Globe } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router-dom";
import {
  LOCALE_STORAGE_KEY,
  type SupportedLocale,
  isLocalizedPublicPath,
  localizedPath,
} from "../lib/localized-routes.js";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "./ui/dropdown-menu.js";

const locales = [
  { code: "zh-CN" as const, label: "简体中文" },
  { code: "en" as const, label: "English" },
  { code: "zh-TW" as const, label: "繁體中文" },
  { code: "ja" as const, label: "日本語" },
  { code: "ko" as const, label: "한국어" },
];

export function LanguageSwitcher() {
  const { i18n } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();

  const changeLanguage = (locale: SupportedLocale) => {
    i18n.changeLanguage(locale);
    localStorage.setItem(LOCALE_STORAGE_KEY, locale);

    if (isLocalizedPublicPath(location.pathname)) {
      navigate(`${localizedPath(locale, location.pathname)}${location.search}${location.hash}`);
    }
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger>
        <span className="group relative flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-foreground/[0.04] hover:text-foreground dark:hover:bg-white/[0.06]">
          <Globe className="h-4 w-4 text-foreground/80" />
        </span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {locales.map((locale) => (
          <DropdownMenuItem
            key={locale.code}
            onClick={() => changeLanguage(locale.code)}
            className={i18n.language === locale.code ? "font-semibold" : ""}
          >
            {locale.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
