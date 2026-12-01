import { Link, useLocation } from "react-router-dom";
import { Mail } from "lucide-react";
import { useTranslation } from "react-i18next";
import { localeFromPathname, rootPathForLocale } from "../lib/localized-routes.js";

export function SiteFooter() {
  const { t } = useTranslation();
  const location = useLocation();
  const currentLocale = localeFromPathname(location.pathname);
  const homePath = currentLocale ? rootPathForLocale(currentLocale) : "/";
  const privacyPath = currentLocale ? `/${currentLocale}/privacy` : "/privacy";
  const termsPath = currentLocale ? `/${currentLocale}/terms` : "/terms";

  return (
    <footer className="border-t border-border/40">
      <div className="mx-auto max-w-7xl px-6 py-7">
        <div className="flex flex-col gap-4 text-[11px] font-mono text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-3">
            <Link
              to={homePath}
              className="shrink-0 text-xs font-medium tracking-[-0.02em] text-foreground transition-colors hover:text-plasma"
            >
              vnext<span className="text-plasma">.</span>
            </Link>
            <div className="text-muted-foreground/50 ml-1">© 2026</div>
          </div>

          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <a 
              href="mailto:support@vnext.cc" 
              className="group flex items-center gap-1.5 text-muted-foreground hover:text-foreground transition-colors"
            >
              <Mail className="h-3.5 w-3.5 transition-transform group-hover:-translate-y-0.5 group-hover:text-plasma" />
              <span>support@vnext.cc</span>
            </a>
            <Link to={privacyPath} className="text-muted-foreground hover:text-foreground transition-colors">
              {t("footer.privacy", "Privacy Policy")}
            </Link>
            <Link to={termsPath} className="text-muted-foreground hover:text-foreground transition-colors">
              {t("footer.terms", "Terms of Service")}
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
