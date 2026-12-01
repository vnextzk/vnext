import { Globe } from "lucide-react";
import { useTranslation } from "react-i18next";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "./ui/dropdown-menu";

const locales = [
  { code: "zh-CN", labelKey: "language.zhCN" },
  { code: "en", labelKey: "language.en" },
  { code: "zh-TW", labelKey: "language.zhTW" },
  { code: "ja", labelKey: "language.ja" },
  { code: "ko", labelKey: "language.ko" },
];

export function LanguageSwitcher() {
  const { i18n, t } = useTranslation();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
        >
          <Globe className="h-4 w-4" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {locales.map((locale) => (
          <DropdownMenuItem
            key={locale.code}
            onClick={() => {
              i18n.changeLanguage(locale.code);
              localStorage.setItem("vnext_admin_locale", locale.code);
            }}
            className={i18n.language === locale.code ? "font-semibold" : ""}
          >
            {t(locale.labelKey)}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
