import { useTranslation } from "react-i18next";
import { CommunityEntryCompact } from "../components/community-entry.js";
import { HeroBadges, Launcher } from "../components/launcher.js";
import { Nav } from "../components/nav.js";
import { SiteFooter } from "../components/site-footer.js";

export function HomePage() {
  const { t } = useTranslation();
  return (
    <div className="min-h-screen bg-background text-foreground relative">
      <div className="fixed inset-0 bg-microdots pointer-events-none" />
      <div className="fixed inset-0 cockpit-vignette pointer-events-none" />

      <div className="relative flex min-h-screen flex-col">
        <Nav />

        <section className="mx-auto flex w-full max-w-7xl flex-1 items-center px-6 py-12 lg:py-16">
          <div className="w-full">
            <div className="mb-9 flex items-center gap-3 font-mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground/65 animate-in fade-in duration-1000 fill-mode-both">
              <span className="h-px w-8 bg-border" />
              <span>Agent-ready CLI deploy</span>
              <span className="h-px w-1.5 bg-border" />
              <span>{t("home.badge")}</span>
            </div>

            <div className="grid items-center gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(430px,0.74fr)] lg:gap-16">
              <div className="max-w-3xl lg:pb-10">
                <div>
                  <h1 className="text-7xl md:text-8xl lg:text-9xl tracking-tighter font-bold leading-none animate-in fade-in slide-in-from-bottom-6 duration-1000 delay-150 fill-mode-both">
                    vnext.
                  </h1>
                  <p className="mt-7 text-xl md:text-2xl text-muted-foreground max-w-xl leading-snug animate-in fade-in slide-in-from-bottom-6 duration-1000 delay-300 fill-mode-both">
                    {t("home.tagline")}
                  </p>
                  <div className="mt-5 animate-in fade-in duration-1000 delay-500 fill-mode-both">
                    <HeroBadges />
                  </div>
                </div>
              </div>

              <div className="mx-auto w-full max-w-xl lg:ml-auto animate-in fade-in slide-in-from-bottom-12 duration-1000 delay-300 fill-mode-both">
                <Launcher />
                <div className="mt-4 flex justify-center lg:justify-end animate-in fade-in duration-1000 delay-700 fill-mode-both">
                  <CommunityEntryCompact />
                </div>
              </div>
            </div>
          </div>
        </section>

        <SiteFooter />
      </div>
    </div>
  );
}
