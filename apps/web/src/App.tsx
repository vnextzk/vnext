import { Suspense, lazy, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Navigate, Route, Routes, useLocation, useParams } from "react-router-dom";
import { Toaster } from "sonner";
import { AnnouncementPopup } from "./components/announcement-popup.js";
import { Seo, localizedSeoPage, seoPages } from "./components/seo.js";
import { AuthProvider, useAuth } from "./lib/auth.js";
import {
  LOCALE_STORAGE_KEY,
  type SupportedLocale,
  isDefaultPublicPath,
  localeFromNavigator,
  localeFromPathname,
  normalizeLocale,
} from "./lib/localized-routes.js";

const AccountPage = lazy(() =>
  import("./pages/AccountPage.js").then((module) => ({ default: module.AccountPage })),
);
const AuthPage = lazy(() =>
  import("./pages/AuthPage.js").then((module) => ({ default: module.AuthPage })),
);
const BillingPage = lazy(() =>
  import("./pages/BillingPage.js").then((module) => ({ default: module.BillingPage })),
);
const CliAuthorizePage = lazy(() =>
  import("./pages/CliAuthorizePage.js").then((module) => ({ default: module.CliAuthorizePage })),
);
const DashboardPage = lazy(() =>
  import("./pages/DashboardPage.js").then((module) => ({ default: module.DashboardPage })),
);
const HomePage = lazy(() =>
  import("./pages/HomePage.js").then((module) => ({ default: module.HomePage })),
);
const HelpPage = lazy(() =>
  import("./pages/HelpPage.js").then((module) => ({ default: module.HelpPage })),
);
const MessagesPage = lazy(() =>
  import("./pages/MessagesPage.js").then((module) => ({ default: module.MessagesPage })),
);
const PrivacyPage = lazy(() =>
  import("./pages/LegalPage.js").then((module) => ({ default: module.PrivacyPage })),
);
const PricingPage = lazy(() =>
  import("./pages/PricingPage.js").then((module) => ({ default: module.PricingPage })),
);
const ProjectDetailPage = lazy(() =>
  import("./pages/ProjectDetailPage.js").then((module) => ({
    default: module.ProjectDetailPage,
  })),
);
const SettingsPage = lazy(() =>
  import("./pages/SettingsPage.js").then((module) => ({ default: module.SettingsPage })),
);
const TermsPage = lazy(() =>
  import("./pages/LegalPage.js").then((module) => ({ default: module.TermsPage })),
);

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (user) {
    return (
      <>
        <Seo
          title="vnext Console"
          description="Manage static website deployments, domains, access settings, and account billing in vnext."
          path="/dashboard"
          noindex
        />
        {children}
      </>
    );
  }
  if (loading) return null;
  if (!user) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

function BillingRedirect() {
  return <Navigate to={`/account/billing${window.location.search}`} replace />;
}

function LocalePathSync() {
  const location = useLocation();
  const { i18n } = useTranslation();

  useEffect(() => {
    const locale = localeFromPathname(location.pathname);
    const nextLocale =
      locale ??
      (isDefaultPublicPath(location.pathname)
        ? localeFromNavigator(navigator.languages ?? [navigator.language])
        : null);
    if (!nextLocale) return;
    if (i18n.language !== nextLocale) {
      i18n.changeLanguage(nextLocale);
    }
    if (locale) {
      localStorage.setItem(LOCALE_STORAGE_KEY, locale);
    }
  }, [i18n, location.pathname]);

  return null;
}

function useRouteLocale(): SupportedLocale | null {
  const params = useParams();
  return normalizeLocale(params.locale);
}

function LocalizedHomeRoute() {
  const locale = useRouteLocale();
  if (!locale) return <Navigate to="/" replace />;
  return (
    <>
      <Seo {...localizedSeoPage("home", locale)} path={`/${locale}/`} alternatePath="/" />
      <HomePage />
    </>
  );
}

function LocalizedHelpRoute() {
  const locale = useRouteLocale();
  if (!locale) return <Navigate to="/help" replace />;
  return (
    <>
      <Seo {...localizedSeoPage("help", locale)} path={`/${locale}/help`} alternatePath="/help" />
      <HelpPage />
    </>
  );
}

function LocalizedPricingRoute() {
  const locale = useRouteLocale();
  if (!locale) return <Navigate to="/pricing" replace />;
  return (
    <>
      <Seo
        {...localizedSeoPage("pricing", locale)}
        path={`/${locale}/pricing`}
        alternatePath="/pricing"
      />
      <PricingPage />
    </>
  );
}

function LocalizedTermsRoute() {
  const locale = useRouteLocale();
  if (!locale) return <Navigate to="/terms" replace />;
  return (
    <>
      <Seo
        {...localizedSeoPage("terms", locale)}
        path={`/${locale}/terms`}
        alternatePath="/terms"
      />
      <TermsPage />
    </>
  );
}

function LocalizedPrivacyRoute() {
  const locale = useRouteLocale();
  if (!locale) return <Navigate to="/privacy" replace />;
  return (
    <>
      <Seo
        {...localizedSeoPage("privacy", locale)}
        path={`/${locale}/privacy`}
        alternatePath="/privacy"
      />
      <PrivacyPage />
    </>
  );
}

function MaintenanceGuard({ children }: { children: React.ReactNode }) {
  const [maintenance, setMaintenance] = useState<boolean | null>(null);
  const { t } = useTranslation();

  useEffect(() => {
    let mounted = true;
    const check = () =>
      fetch("/api/status")
        .then((r) => r.json())
        .then((d) => {
          if (mounted) setMaintenance(d.data?.maintenance_mode === true);
        })
        .catch(() => {
          if (mounted) setMaintenance(false);
        });
    check();
    const timer = setInterval(check, 60_000);
    return () => {
      mounted = false;
      clearInterval(timer);
    };
  }, []);

  if (maintenance === null) return null;

  if (maintenance) {
    return (
      <div className="min-h-screen bg-background text-foreground relative">
        <div className="fixed inset-0 bg-microdots pointer-events-none" />
        <div className="fixed inset-0 cockpit-vignette pointer-events-none" />

        <header className="relative border-b border-border/60 backdrop-blur-md bg-background/30">
          <div className="mx-auto max-w-7xl px-6 h-14 flex items-center">
            <span className="font-mono text-base font-medium tracking-[-0.04em]">
              vnext<span className="text-plasma">.</span>
            </span>
          </div>
        </header>

        <div className="relative flex min-h-[calc(100vh-3.5rem)] items-center justify-center px-6">
          <div className="max-w-lg w-full">
            <div className="tactile rounded-xl p-8 text-center space-y-6">
              <div className="mx-auto w-16 h-16 rounded-full bg-plasma/10 border border-plasma/20 flex items-center justify-center">
                <svg
                  aria-hidden="true"
                  className="w-7 h-7 text-plasma"
                  fill="none"
                  focusable="false"
                  stroke="currentColor"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="1.5"
                  viewBox="0 0 24 24"
                >
                  <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />
                </svg>
              </div>

              <div className="space-y-2">
                <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
                  {t("app.systemStatus")}
                </div>
                <h1 className="text-2xl font-bold tracking-tight">{t("app.maintenance")}</h1>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  {t("app.maintenanceDesc")}
                </p>
              </div>

              <div className="flex items-center justify-center gap-3 font-mono text-[10px] text-muted-foreground/60">
                <span className="flex items-center gap-1.5">
                  <span className="h-1.5 w-1.5 rounded-full bg-amber-500 animate-pulse" />
                  {t("app.serviceSuspended")}
                </span>
                <span className="h-px w-4 bg-border" />
                <span>{t("app.refreshLater")}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}

export default function App() {
  return (
    <MaintenanceGuard>
      <AuthProvider>
        <LocalePathSync />
        <AnnouncementPopup />
        <Suspense fallback={null}>
          <Routes>
            <Route
              path="/"
              element={
                <>
                  <Seo {...seoPages.home} path="/" alternatePath="/" />
                  <HomePage />
                </>
              }
            />
            <Route path="/:locale" element={<LocalizedHomeRoute />} />
            <Route
              path="/help"
              element={
                <>
                  <Seo {...seoPages.help} path="/help" alternatePath="/help" />
                  <HelpPage />
                </>
              }
            />
            <Route path="/:locale/help" element={<LocalizedHelpRoute />} />
            <Route
              path="/pricing"
              element={
                <>
                  <Seo {...seoPages.pricing} path="/pricing" alternatePath="/pricing" />
                  <PricingPage />
                </>
              }
            />
            <Route path="/:locale/pricing" element={<LocalizedPricingRoute />} />
            <Route
              path="/login"
              element={
                <>
                  <Seo
                    title="Log in to vnext"
                    description="Log in to manage your vnext static website deployments."
                    path="/login"
                    noindex
                  />
                  <AuthPage />
                </>
              }
            />
            <Route
              path="/terms"
              element={
                <>
                  <Seo {...seoPages.terms} path="/terms" alternatePath="/terms" />
                  <TermsPage />
                </>
              }
            />
            <Route path="/:locale/terms" element={<LocalizedTermsRoute />} />
            <Route
              path="/privacy"
              element={
                <>
                  <Seo {...seoPages.privacy} path="/privacy" alternatePath="/privacy" />
                  <PrivacyPage />
                </>
              }
            />
            <Route path="/:locale/privacy" element={<LocalizedPrivacyRoute />} />
            <Route path="/console" element={<Navigate to="/dashboard" replace />} />
            <Route
              path="/cli/authorize"
              element={
                <>
                  <Seo
                    title="Authorize vnext CLI"
                    description="Authorize the vnext CLI to deploy static websites from your local development environment."
                    path="/cli/authorize"
                    noindex
                  />
                  <CliAuthorizePage />
                </>
              }
            />
            <Route path="/billing" element={<BillingRedirect />} />
            <Route
              path="/dashboard"
              element={
                <ProtectedRoute>
                  <DashboardPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/account"
              element={
                <ProtectedRoute>
                  <AccountPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/messages"
              element={
                <ProtectedRoute>
                  <MessagesPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/account/billing"
              element={
                <ProtectedRoute>
                  <BillingPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/projects/:projectId"
              element={
                <ProtectedRoute>
                  <ProjectDetailPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/projects/:projectId/settings"
              element={
                <ProtectedRoute>
                  <SettingsPage />
                </ProtectedRoute>
              }
            />
          </Routes>
        </Suspense>
        <Toaster
          position="top-center"
          toastOptions={{
            style: { fontFamily: "var(--font-mono)", fontSize: "12px" },
          }}
        />
      </AuthProvider>
    </MaintenanceGuard>
  );
}
