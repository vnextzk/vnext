import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Nav } from "../components/nav.js";
import { SiteFooter } from "../components/site-footer.js";

const updatedAt = "2026-06-04";
const version = "v1.0.0";

function LegalLayout({
  title,
  subtitle,
  sections,
}: {
  title: string;
  subtitle: string;
  sections: Array<{ title: string; body: string }>;
}) {
  const { t } = useTranslation();
  return (
    <div className="min-h-screen bg-background text-foreground relative">
      <div className="fixed inset-0 bg-microdots pointer-events-none" />
      <div className="fixed inset-0 cockpit-vignette pointer-events-none" />

      <div className="relative flex min-h-screen flex-col">
        <Nav />
        <main className="mx-auto w-full max-w-4xl flex-1 px-6 py-12 lg:py-16">
          <div className="mb-8 flex items-center gap-3 font-mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
            <span className="h-px w-8 bg-border" />
            <span>{version}</span>
            <span className="h-px w-1.5 bg-border" />
            <span>{t("legal.updatedOn", { date: updatedAt })}</span>
          </div>

          <div className="space-y-4">
            <h1 className="text-4xl font-bold tracking-tight md:text-5xl">{title}</h1>
            <p className="max-w-2xl text-sm leading-7 text-muted-foreground">{subtitle}</p>
          </div>

          <div className="mt-10 space-y-4">
            {sections.map((section) => (
              <section
                key={section.title}
                className="rounded-xl border border-border bg-background/35 p-5"
              >
                <h2 className="text-base font-semibold tracking-tight">{section.title}</h2>
                <p className="mt-3 text-sm leading-7 text-muted-foreground">{section.body}</p>
              </section>
            ))}
          </div>

          <div className="mt-8">
            <Link
              to="/"
              className="inline-flex h-10 items-center justify-center rounded-lg border border-border bg-background/70 px-4 text-xs font-medium text-foreground transition hover:border-border-strong"
            >
              {t("legal.backToHome")}
            </Link>
          </div>
        </main>
        <SiteFooter />
      </div>
    </div>
  );
}

function buildTermsSections(t: (key: string) => string) {
  return [
    { title: t("legal.terms.1.title"), body: t("legal.terms.1.body") },
    { title: t("legal.terms.2.title"), body: t("legal.terms.2.body") },
    { title: t("legal.terms.3.title"), body: t("legal.terms.3.body") },
    { title: t("legal.terms.4.title"), body: t("legal.terms.4.body") },
    { title: t("legal.terms.5.title"), body: t("legal.terms.5.body") },
    { title: t("legal.terms.6.title"), body: t("legal.terms.6.body") },
    { title: t("legal.terms.7.title"), body: t("legal.terms.7.body") },
    { title: t("legal.terms.8.title"), body: t("legal.terms.8.body") },
  ];
}

function buildPrivacySections(t: (key: string) => string) {
  return [
    { title: t("legal.privacy.1.title"), body: t("legal.privacy.1.body") },
    { title: t("legal.privacy.2.title"), body: t("legal.privacy.2.body") },
    { title: t("legal.privacy.3.title"), body: t("legal.privacy.3.body") },
    { title: t("legal.privacy.4.title"), body: t("legal.privacy.4.body") },
    { title: t("legal.privacy.5.title"), body: t("legal.privacy.5.body") },
    { title: t("legal.privacy.6.title"), body: t("legal.privacy.6.body") },
    { title: t("legal.privacy.7.title"), body: t("legal.privacy.7.body") },
    { title: t("legal.privacy.8.title"), body: t("legal.privacy.8.body") },
  ];
}

export function TermsPage() {
  const { t } = useTranslation();
  return (
    <LegalLayout
      title={t("legal.termsTitle")}
      subtitle={t("legal.termsSubtitle")}
      sections={buildTermsSections(t)}
    />
  );
}

export function PrivacyPage() {
  const { t } = useTranslation();
  return (
    <LegalLayout
      title={t("legal.privacyTitle")}
      subtitle={t("legal.privacySubtitle")}
      sections={buildPrivacySections(t)}
    />
  );
}
