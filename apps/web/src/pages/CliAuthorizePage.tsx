import { Check, Loader2, Terminal } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, Navigate } from "react-router-dom";
import { Nav } from "../components/nav.js";
import { ApiError, apiGet, apiPost } from "../lib/api.js";
import { useAuth } from "../lib/auth.js";

type AuthorizationInfo = {
  user_code: string;
  status: string;
  client_name: string | null;
  expires_at: string;
  approved_at: string | null;
};

export function CliAuthorizePage() {
  const { t } = useTranslation();
  const { user, loading } = useAuth();
  const code = useMemo(
    () => new URLSearchParams(window.location.search).get("code")?.trim().toUpperCase() ?? "",
    [],
  );
  const [info, setInfo] = useState<AuthorizationInfo | null>(null);
  const [error, setError] = useState("");
  const [approving, setApproving] = useState(false);
  const [approved, setApproved] = useState(false);

  useEffect(() => {
    if (!user || !code) return;
    apiGet<AuthorizationInfo>(`/api/cli/device-authorizations/${encodeURIComponent(code)}`)
      .then((data) => {
        setInfo(data);
        setApproved(data.status === "approved");
      })
      .catch((err) => {
        setError(err instanceof ApiError ? err.message : t("cli.authNotFound"));
      });
  }, [code, user, t]);

  if (!code) {
    return <AuthorizeShell title={t("cli.missingCode")} message={t("cli.missingCodeMsg")} />;
  }
  if (!loading && !user) {
    return (
      <Navigate to={`/login?next=${encodeURIComponent(`/cli/authorize?code=${code}`)}`} replace />
    );
  }

  const approve = async () => {
    setApproving(true);
    setError("");
    try {
      await apiPost(`/api/cli/device-authorizations/${encodeURIComponent(code)}/approve`, {});
      setApproved(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("cli.approveFailed"));
    } finally {
      setApproving(false);
    }
  };

  return (
    <AuthorizeShell>
      <div className="mx-auto w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-sm">
        <div className="mb-6 flex items-start gap-4">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-border bg-background text-plasma">
            {approved ? <Check className="h-5 w-5" /> : <Terminal className="h-5 w-5" />}
          </div>
          <div>
            <h1 className="text-xl font-semibold tracking-tight">
              {approved ? t("cli.titleDone") : t("cli.title")}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {approved ? t("cli.descDone") : t("cli.desc")}
            </p>
          </div>
        </div>

        <div className="space-y-3 rounded-xl border border-border bg-background/60 p-4 text-sm">
          <div className="flex justify-between gap-4">
            <span className="text-muted-foreground">{t("cli.authCode")}</span>
            <span className="font-mono font-medium">{code}</span>
          </div>
          <div className="flex justify-between gap-4">
            <span className="text-muted-foreground">{t("cli.client")}</span>
            <span>{info?.client_name ?? "vnext CLI"}</span>
          </div>
          <div className="flex justify-between gap-4">
            <span className="text-muted-foreground">{t("cli.account")}</span>
            <span>{user?.username}</span>
          </div>
        </div>

        {error && (
          <p className="mt-4 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {error}
          </p>
        )}

        {approved ? (
          <Link
            to="/dashboard"
            className="mt-5 inline-flex h-10 w-full items-center justify-center rounded-lg bg-foreground px-4 text-sm font-medium text-background"
          >
            {t("cli.backToConsole")}
          </Link>
        ) : (
          <button
            type="button"
            onClick={approve}
            disabled={approving || Boolean(error)}
            className="mt-5 inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-foreground px-4 text-sm font-medium text-background transition hover:opacity-90 disabled:opacity-50"
          >
            {approving && <Loader2 className="h-4 w-4 animate-spin" />}
            {approving ? t("cli.approving") : t("cli.confirm")}
          </button>
        )}
      </div>
    </AuthorizeShell>
  );
}

function AuthorizeShell({
  children,
  title,
  message,
}: {
  children?: React.ReactNode;
  title?: string;
  message?: string;
}) {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <Nav />
      <main className="flex min-h-[calc(100vh-3.5rem)] items-center justify-center px-6 py-12">
        {children ?? (
          <div className="max-w-md rounded-2xl border border-border bg-card p-6 text-center shadow-sm">
            <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
            <p className="mt-2 text-sm text-muted-foreground">{message}</p>
          </div>
        )}
      </main>
    </div>
  );
}
