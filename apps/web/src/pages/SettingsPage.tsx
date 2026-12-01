import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  LoaderCircle,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { type ReactNode, useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import { Breadcrumbs } from "../components/breadcrumbs.js";
import { Nav } from "../components/nav.js";
import { SiteFooter } from "../components/site-footer.js";
import { apiDel, apiGet, apiPatch, apiPost, apiPut } from "../lib/api.js";
import { useAuth } from "../lib/auth.js";

const BASE_DOMAIN = import.meta.env.VITE_APP_BASE_DOMAIN;

type ProjectDetail = {
  id: string;
  name: string;
  url: string;
  custom_subdomain: string | null;
  status: string;
  is_online: boolean;
  password_enabled: boolean;
  password: string | null;
  current_deployment_id: string | null;
};

type CustomDomainItem = {
  id: string;
  domain: string;
  status: string;
  created_at: string;
};

function ConfirmDialog({
  open,
  title,
  description,
  confirmText,
  loading,
  danger = true,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmText: string;
  loading?: boolean;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onCancel} />
      <div className="relative w-full max-w-sm mx-4 rounded-2xl border border-border bg-card tactile-elevated p-6 shadow-[0_25px_80px_-16px_rgba(0,0,0,0.5)]">
        <h3 className="text-sm font-medium tracking-tight text-foreground">{title}</h3>
        <p className="mt-2 text-sm text-muted-foreground leading-relaxed">{description}</p>
        <div className="mt-6 flex items-center justify-end gap-2">
          <button
            onClick={onCancel}
            disabled={loading}
            className="h-10 px-4 rounded-lg border border-border text-sm text-muted-foreground hover:text-foreground transition disabled:opacity-40"
          >
            {t("common.cancel")}
          </button>
          <button
            onClick={onConfirm}
            disabled={loading}
            className={`h-10 px-4 rounded-lg border text-sm transition disabled:opacity-50 flex items-center gap-1.5 ${
              danger
                ? "border-destructive/30 text-destructive hover:bg-destructive/10"
                : "border-border text-foreground hover:bg-accent/60"
            }`}
          >
            {loading ? (
              <>
                <span
                  className={`h-3 w-3 rounded-full border border-t-transparent ${danger ? "border-destructive/30" : "border-foreground/30"}`}
                />
                {confirmText}
              </>
            ) : (
              confirmText
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ---------- DNS Guide Component ---------- */

function DNSGuide({ copied, setCopied }: { copied: boolean; setCopied: (v: boolean) => void }) {
  const { t } = useTranslation();
  return (
    <div className="space-y-6">
      {/* DNS Table */}
      <div>
        <h3 className="text-sm font-medium text-foreground mb-3">{t("settings.dnsConfig")}</h3>
        <div className="rounded-lg border border-border overflow-hidden font-mono text-sm">
          <div className="grid grid-cols-[120px_1fr_auto]">
            <div className="px-4 py-3 bg-muted/40 text-muted-foreground text-[11px] uppercase tracking-wider font-medium border-b border-border">
              {t("settings.recordType")}
            </div>
            <div className="px-4 py-3 bg-muted/40 text-muted-foreground text-[11px] uppercase tracking-wider font-medium border-b border-border">
              {t("settings.hostRecord")}
            </div>
            <div className="px-4 py-3 bg-muted/40 text-muted-foreground text-[11px] uppercase tracking-wider font-medium border-b border-border">
              {t("settings.recordValue")}
            </div>
            <div className="px-4 py-3 text-foreground font-medium">CNAME</div>
            <div className="px-4 py-3 text-foreground font-medium">@ 或 www</div>
            <div className="px-4 py-3 flex items-center gap-2">
              <span className="text-foreground font-medium">custom.{BASE_DOMAIN}</span>
              <button
                onClick={() => {
                  navigator.clipboard.writeText(`custom.${BASE_DOMAIN}`);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1500);
                }}
                className="h-7 w-7 rounded hover:bg-accent/60 flex items-center justify-center text-muted-foreground/50 hover:text-muted-foreground transition shrink-0"
              >
                {copied ? (
                  <Check className="h-3.5 w-3.5 text-plasma" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Steps */}
      <div>
        <h3 className="text-sm font-medium text-foreground mb-4">{t("settings.configSteps")}</h3>
        <div className="space-y-5">
          {[
            {
              step: "01",
              title: t("settings.dnsStep1.title"),
              desc: t("settings.dnsStep1.desc"),
            },
            {
              step: "02",
              title: t("settings.dnsStep2.title"),
              desc: t("settings.dnsStep2.desc", { domain: BASE_DOMAIN }),
            },
            {
              step: "03",
              title: t("settings.dnsStep3.title"),
              desc: t("settings.dnsStep3.desc"),
            },
            {
              step: "04",
              title: t("settings.dnsStep4.title"),
              desc: t("settings.dnsStep4.desc"),
            },
          ].map((s) => (
            <div key={s.step} className="flex gap-4">
              <div className="flex flex-col items-center">
                <div className="h-7 w-7 rounded-full bg-foreground/5 border border-border flex items-center justify-center shrink-0">
                  <span className="text-[11px] font-medium text-muted-foreground">{s.step}</span>
                </div>
                <div className="flex-1 w-px bg-border mt-2" />
              </div>
              <div className="flex-1 pb-1">
                <p className="text-sm font-medium text-foreground">{s.title}</p>
                <p className="mt-1 text-sm text-muted-foreground leading-relaxed">{s.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function SettingsRow({
  title,
  description,
  badge,
  danger,
  children,
}: {
  title: string;
  description: string;
  badge?: string;
  danger?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="grid gap-4 border-b border-border px-6 py-5 last:border-b-0 md:grid-cols-[250px_minmax(0,1fr)] md:gap-8">
      <div>
        <div className="flex items-center gap-2">
          <h2 className={`text-sm font-medium ${danger ? "text-destructive" : "text-foreground"}`}>
            {title}
          </h2>
          {badge && (
            <span className="rounded border border-plasma/25 bg-plasma/10 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-wider text-plasma">
              {badge}
            </span>
          )}
        </div>
        <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{description}</p>
      </div>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export function SettingsPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const { user } = useAuth();
  const navigate = useNavigate();
  const { t } = useTranslation();

  const [project, setProject] = useState<ProjectDetail | null>(null);
  const [domains, setDomains] = useState<CustomDomainItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<"basic" | "domain">("basic");

  /* Basic config */
  const [name, setName] = useState("");
  const [customSubdomain, setCustomSubdomain] = useState("");
  const [editingName, setEditingName] = useState(false);
  const [editingSubdomain, setEditingSubdomain] = useState(false);
  const [savingName, setSavingName] = useState(false);
  const [savingSubdomain, setSavingSubdomain] = useState(false);
  const [showSubdomainUnbindConfirm, setShowSubdomainUnbindConfirm] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);

  /* Password config */
  const [passwordEnabled, setPasswordEnabled] = useState(false);
  const [accessPassword, setAccessPassword] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);
  const [togglingPassword, setTogglingPassword] = useState(false);

  /* Domain config */
  const [newDomain, setNewDomain] = useState("");
  const [addingDomain, setAddingDomain] = useState(false);
  const [removingDomain, setRemovingDomain] = useState(false);
  const [showRemoveConfirm, setShowRemoveConfirm] = useState(false);
  const [domainToRemove, setDomainToRemove] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [verifyResult, setVerifyResult] = useState<{
    status: string;
    ssl_status?: string | null;
    verification_errors?: string[];
  } | null>(null);
  const [copied, setCopied] = useState(false);

  const isPro = user?.plan === "pro";

  const fetchData = useCallback(async () => {
    if (!projectId) return;
    setLoading(true);
    try {
      const [proj, domainData] = await Promise.all([
        apiGet<ProjectDetail>(`/api/projects/${projectId}`),
        apiGet<{ items: CustomDomainItem[] }>(`/api/projects/${projectId}/domains`),
      ]);
      setProject(proj);
      setDomains(domainData.items);
      setName(proj.name);
      setCustomSubdomain(proj.custom_subdomain ?? "");
      setPasswordEnabled(proj.password_enabled);
      setAccessPassword(proj.password ?? "");
    } catch {
      toast.error(t("settings.toast.loadFailed"));
      navigate("/dashboard");
    } finally {
      setLoading(false);
    }
  }, [projectId, navigate, t]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleSaveName = async () => {
    if (!projectId || !name.trim() || name.trim() === project?.name || savingName) return;
    setSavingName(true);
    try {
      await apiPatch(`/api/projects/${projectId}`, { name: name.trim() });
      setProject((p) => (p ? { ...p, name: name.trim() } : null));
      setEditingName(false);
      toast.success(t("settings.toast.nameUpdated"));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("settings.toast.updateFailed"));
    } finally {
      setSavingName(false);
    }
  };

  const handleSaveSubdomain = async () => {
    if (!projectId || savingSubdomain) return;
    const val = customSubdomain.trim() || null;
    if (!val) {
      toast.error(t("settings.toast.subdomainRequired"));
      return;
    }
    if (val === project?.custom_subdomain) return;
    if (val && (!/^[a-z0-9][a-z0-9-]*[a-z0-9]$/.test(val) || val.length < 3 || val.length > 20)) {
      toast.error(t("settings.toast.subdomainFormat"));
      return;
    }
    setSavingSubdomain(true);
    try {
      await apiPut(`/api/projects/${projectId}/custom-subdomain`, { custom_subdomain: val });
      setProject((p) => (p ? { ...p, custom_subdomain: val } : null));
      setEditingSubdomain(false);
      toast.success(
        project?.custom_subdomain
          ? t("settings.toast.subdomainModified")
          : t("settings.toast.subdomainBound"),
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("settings.toast.updateFailed"));
    } finally {
      setSavingSubdomain(false);
    }
  };

  const handleUnbindSubdomain = async () => {
    if (!projectId || savingSubdomain || !project?.custom_subdomain) return;
    setSavingSubdomain(true);
    try {
      await apiPut(`/api/projects/${projectId}/custom-subdomain`, { custom_subdomain: null });
      setProject((p) => (p ? { ...p, custom_subdomain: null } : null));
      setCustomSubdomain("");
      setEditingSubdomain(false);
      toast.success(t("settings.toast.subdomainUnbound"));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("settings.toast.unbindFailed"));
    } finally {
      setSavingSubdomain(false);
      setShowSubdomainUnbindConfirm(false);
    }
  };

  const handleAddDomain = async () => {
    if (!projectId || !newDomain.trim() || addingDomain) return;
    setAddingDomain(true);
    try {
      const r = await apiPost<{ id: string; domain: string; status: string; cname: string }>(
        `/api/projects/${projectId}/domains`,
        { domain: newDomain.trim() },
      );
      setDomains((prev) => [
        ...prev,
        { id: r.id, domain: r.domain, status: r.status, created_at: new Date().toISOString() },
      ]);
      setNewDomain("");
      toast.success(t("settings.toast.domainAdded"));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("settings.toast.domainAddFailed"));
    } finally {
      setAddingDomain(false);
    }
  };

  const handleRemoveDomain = async (domain: string) => {
    if (!projectId || removingDomain) return;
    setRemovingDomain(true);
    try {
      await apiDel(`/api/projects/${projectId}/domains/${domain}`);
      setDomains((prev) => prev.filter((d) => d.domain !== domain));
      toast.success(t("settings.toast.domainRemoved"));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("settings.toast.domainRemoveFailed"));
    } finally {
      setRemovingDomain(false);
      setShowRemoveConfirm(false);
      setDomainToRemove(null);
    }
  };

  const handleVerifyDomain = async () => {
    if (!projectId || verifying) return;
    if (!activeDomain) return;
    setVerifying(true);
    setVerifyResult(null);
    try {
      const result = await apiPost<{
        status: string;
        ssl_status?: string | null;
        verification_errors?: string[];
      }>(`/api/projects/${projectId}/domains/${activeDomain.domain}/verify`, {});
      setVerifyResult(result);
      setDomains((prev) =>
        prev.map((d) => (d.domain === activeDomain.domain ? { ...d, status: result.status } : d)),
      );
      if (result.status === "active") {
        toast.success(t("settings.toast.verifySuccess"));
      } else if (result.status === "failed") {
        toast.error(t("settings.toast.verifyFailed"));
      } else {
        toast.success(t("settings.toast.dnsDetected"));
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("settings.toast.verifyError"));
    } finally {
      setVerifying(false);
    }
  };

  const handleTogglePassword = async () => {
    if (!projectId || togglingPassword) return;
    setTogglingPassword(true);
    try {
      await apiPut(`/api/projects/${projectId}/password`, { password: null });
      setPasswordEnabled(false);
      setAccessPassword("");
      toast.success(t("settings.toast.passwordClosed"));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("settings.toast.passwordCloseFailed"));
    } finally {
      setTogglingPassword(false);
    }
  };

  const handleSavePassword = async (password: string) => {
    if (!projectId || savingPassword) return;
    setSavingPassword(true);
    try {
      await apiPut(`/api/projects/${projectId}/password`, { password });
      setPasswordEnabled(true);
      toast.success(
        project?.password_enabled
          ? t("settings.toast.passwordUpdated")
          : t("settings.toast.passwordOpened"),
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("settings.toast.passwordSaveFailed"));
    } finally {
      setSavingPassword(false);
    }
  };

  const handleDeleteProject = async () => {
    if (!projectId || deleting) return;
    setDeleting(true);
    try {
      await apiDel(`/api/projects/${projectId}`);
      toast.success(t("settings.toast.projectDeleted"));
      navigate("/dashboard");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("settings.toast.deleteFailed"));
    } finally {
      setDeleting(false);
      setShowDeleteConfirm(false);
    }
  };

  if (loading || !project) {
    return (
      <div className="min-h-screen bg-background text-foreground relative animate-pulse">
        <div className="fixed inset-0 bg-microdots pointer-events-none" />
        <div className="fixed inset-0 cockpit-vignette pointer-events-none" />
        <div className="relative">
          <Nav />
          <div className="mx-auto max-w-2xl px-6 pt-12 pb-32 space-y-6">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-24 rounded-xl bg-muted/60" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  const activeDomain = domains[0] ?? null;

  return (
    <div className="min-h-screen bg-background text-foreground relative">
      <div className="fixed inset-0 bg-microdots pointer-events-none" />
      <div className="fixed inset-0 cockpit-vignette pointer-events-none" />
      <div className="relative flex min-h-screen flex-col">
        <Nav />
        <div className="mx-auto w-full max-w-3xl flex-1 px-6 pb-16 pt-10">
          <div className="mb-8">
            <Breadcrumbs
              items={[
                { label: t("nav.dashboard"), to: "/dashboard" },
                { label: t("dashboard.breadcrumb.projectList"), to: "/dashboard" },
                { label: project.name, to: `/projects/${project.id}` },
                { label: t("settings.breadcrumb.settings") },
              ]}
            />
          </div>

          {/* Tabs */}
          <div className="flex items-center gap-6 border-b border-border mb-6">
            {[
              { key: "basic" as const, label: t("settings.tab.basic") },
              { key: "domain" as const, label: t("settings.tab.domain") },
            ].map((tab) => (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={`-mb-px rounded-t px-0.5 pb-3 text-sm font-medium transition border-b-2 outline-none focus-visible:ring-2 focus-visible:ring-foreground/15 focus-visible:ring-offset-4 focus-visible:ring-offset-background ${
                  activeTab === tab.key
                    ? "text-foreground border-foreground"
                    : "text-muted-foreground border-transparent hover:text-foreground"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {activeTab === "basic" && (
            <div className="border border-border rounded-xl bg-card overflow-hidden">
              <SettingsRow
                title={t("settings.projectName")}
                description={t("settings.projectNameDesc")}
              >
                {editingName ? (
                  <div className="flex max-w-xl items-center gap-2">
                    <input
                      id="project-name"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") handleSaveName();
                      }}
                      className="h-10 min-w-0 flex-1 rounded-lg border border-border bg-background/60 px-3.5 text-sm text-foreground outline-none transition focus:border-foreground/30 focus:ring-0"
                    />
                    <button
                      onClick={() => {
                        setName(project.name);
                        setEditingName(false);
                      }}
                      disabled={savingName}
                      className="h-10 shrink-0 rounded-lg border border-border px-4 text-sm text-muted-foreground transition hover:text-foreground disabled:opacity-40"
                    >
                      {t("common.cancel")}
                    </button>
                    <button
                      onClick={handleSaveName}
                      disabled={!name.trim() || name.trim() === project.name || savingName}
                      className="flex h-10 shrink-0 items-center gap-1.5 rounded-lg border border-border px-4 text-sm text-foreground transition hover:bg-accent/60 disabled:opacity-40"
                    >
                      {savingName ? (
                        <>
                          <span className="h-3 w-3 rounded-full border border-foreground/30 border-t-transparent animate-spin" />
                          {t("common.save")}
                        </>
                      ) : (
                        t("common.save")
                      )}
                    </button>
                  </div>
                ) : (
                  <div className="flex max-w-xl items-center justify-between gap-4">
                    <span className="min-w-0 truncate text-base font-medium tracking-tight text-foreground">
                      {project.name}
                    </span>
                    <button
                      onClick={() => {
                        setName(project.name);
                        setEditingName(true);
                      }}
                      className="h-9 shrink-0 rounded-lg border border-border px-3.5 text-sm text-foreground transition hover:bg-accent/60"
                    >
                      {t("common.edit")}
                    </button>
                  </div>
                )}
              </SettingsRow>

              <SettingsRow
                title={t("settings.platformSubdomain")}
                description={t("settings.platformSubdomainDesc", { domain: BASE_DOMAIN })}
                badge={!isPro ? "Pro" : undefined}
              >
                <div className={`max-w-xl ${!isPro ? "pointer-events-none opacity-50" : ""}`}>
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0 flex-1">
                      <span className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
                        {t("settings.currentAddress")}
                      </span>
                      <div className="mt-1 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                        <span className="min-w-0 break-all font-mono text-sm text-foreground">
                          {project.custom_subdomain
                            ? `https://${project.custom_subdomain}.${BASE_DOMAIN}`
                            : t("settings.unbound")}
                        </span>
                        <span
                          className={`shrink-0 rounded-full border px-2 py-0.5 font-mono text-[11px] ${
                            project.custom_subdomain
                              ? "border-emerald-live/20 bg-emerald-live/10 text-emerald-live"
                              : "border-border bg-muted/40 text-muted-foreground"
                          }`}
                        >
                          {project.custom_subdomain ? t("settings.bound") : t("settings.unbound")}
                        </span>
                      </div>
                    </div>
                    {!editingSubdomain && (
                      <div className="flex shrink-0 items-center gap-2">
                        <button
                          onClick={() => {
                            setCustomSubdomain(project.custom_subdomain ?? "");
                            setEditingSubdomain(true);
                          }}
                          disabled={!isPro}
                          className="h-9 rounded-lg border border-border px-3.5 text-sm text-foreground transition hover:bg-accent/60 disabled:opacity-40"
                        >
                          {project.custom_subdomain ? t("common.edit") : t("settings.bind")}
                        </button>
                        {project.custom_subdomain && (
                          <button
                            onClick={() => setShowSubdomainUnbindConfirm(true)}
                            disabled={savingSubdomain}
                            className="h-9 rounded-lg border border-border px-3.5 text-sm text-foreground transition hover:bg-accent/60 disabled:opacity-40"
                          >
                            {t("settings.unbind")}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                  {!editingSubdomain && (
                    <p className="mt-3 text-[12px] text-muted-foreground font-mono">
                      {t("settings.subdomainTiming")}
                    </p>
                  )}
                  {editingSubdomain && (
                    <div className="mt-4">
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                        <div className="flex min-w-0 flex-1 items-center gap-2 font-mono text-sm">
                          <span className="shrink-0 text-muted-foreground">https://</span>
                          <input
                            id="platform-subdomain"
                            value={customSubdomain}
                            onChange={(e) => setCustomSubdomain(e.target.value.toLowerCase())}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") handleSaveSubdomain();
                            }}
                            placeholder={
                              project.custom_subdomain
                                ? t("settings.subdomainInputPlaceholder")
                                : "myapp"
                            }
                            disabled={!isPro || savingSubdomain}
                            className="h-10 min-w-0 flex-1 rounded-lg border border-border bg-background/60 px-3.5 text-sm text-foreground outline-none transition focus:border-foreground/30 focus:ring-0 disabled:opacity-50"
                          />
                          <span className="shrink-0 text-muted-foreground">.{BASE_DOMAIN}</span>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <button
                            onClick={() => {
                              setCustomSubdomain(project.custom_subdomain ?? "");
                              setEditingSubdomain(false);
                            }}
                            disabled={savingSubdomain}
                            className="h-10 rounded-lg border border-border px-4 text-sm text-muted-foreground transition hover:text-foreground disabled:opacity-40"
                          >
                            {t("common.cancel")}
                          </button>
                          <button
                            onClick={handleSaveSubdomain}
                            disabled={
                              !isPro ||
                              !customSubdomain.trim() ||
                              customSubdomain.trim() === (project.custom_subdomain ?? "") ||
                              savingSubdomain
                            }
                            className="flex h-10 items-center gap-1.5 rounded-lg border border-border px-4 text-sm text-foreground transition hover:bg-accent/60 disabled:opacity-40"
                          >
                            {savingSubdomain ? (
                              <>
                                <span className="h-3 w-3 rounded-full border border-foreground/30 border-t-transparent animate-spin" />
                                {t("common.save")}
                              </>
                            ) : (
                              t("common.save")
                            )}
                          </button>
                        </div>
                      </div>
                      <p className="mt-2 text-[12px] text-muted-foreground font-mono">
                        {t("settings.subdomainFormat")}
                      </p>
                    </div>
                  )}
                </div>
              </SettingsRow>

              <SettingsRow
                title={t("settings.passwordAccess")}
                description={t("settings.passwordAccessDesc")}
                badge={!isPro ? "Pro" : undefined}
              >
                <div className={`space-y-3 ${!isPro ? "pointer-events-none opacity-50" : ""}`}>
                  <button
                    type="button"
                    disabled={togglingPassword}
                    onClick={() => {
                      if (passwordEnabled) {
                        handleTogglePassword();
                      } else {
                        setPasswordEnabled(true);
                      }
                    }}
                    className={`relative inline-flex h-6 w-11 shrink-0 rounded-full border-2 border-transparent transition-colors duration-200 ${
                      togglingPassword ? "cursor-not-allowed opacity-60" : "cursor-pointer"
                    } ${passwordEnabled ? "bg-plasma" : "bg-input"}`}
                  >
                    <span
                      className={`pointer-events-none inline-flex h-5 w-5 items-center justify-center rounded-full bg-white shadow-sm ring-0 transition-transform duration-200 ${
                        passwordEnabled ? "translate-x-5" : "translate-x-0"
                      }`}
                    >
                      {togglingPassword && (
                        <LoaderCircle className="h-3 w-3 animate-spin text-muted-foreground" />
                      )}
                    </span>
                  </button>
                  {passwordEnabled && (
                    <div className="flex items-center gap-2">
                      <input
                        type="password"
                        value={accessPassword}
                        onChange={(e) => setAccessPassword(e.target.value)}
                        placeholder={
                          project?.password_enabled
                            ? t("settings.passwordAlreadySet")
                            : t("settings.passwordPlaceholder")
                        }
                        className="h-10 w-full max-w-xs rounded-lg border border-input bg-background/60 px-3 text-sm outline-none transition focus:border-plasma focus:ring-1 focus:ring-plasma/30"
                      />
                      <button
                        onClick={() => {
                          const pw = accessPassword.trim();
                          if (!pw) {
                            toast.error(t("settings.toast.passwordRequired"));
                            return;
                          }
                          if (pw.length < 6) {
                            toast.error(t("settings.toast.passwordMin6"));
                            return;
                          }
                          if (!/^[a-zA-Z0-9]+$/.test(pw)) {
                            toast.error(t("settings.toast.passwordAlphanumeric"));
                            return;
                          }
                          if (pw.length > 128) {
                            toast.error(t("settings.toast.passwordMax128"));
                            return;
                          }
                          handleSavePassword(pw);
                        }}
                        disabled={savingPassword}
                        className="inline-flex h-10 shrink-0 items-center justify-center rounded-lg bg-foreground px-4 text-sm font-medium text-background transition hover:-translate-y-px active:translate-y-0 disabled:opacity-50"
                      >
                        {savingPassword ? (
                          <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          t("common.save")
                        )}
                      </button>
                    </div>
                  )}
                  {passwordEnabled && (
                    <p className="text-[12px] text-muted-foreground font-mono">
                      {t("settings.passwordTiming")}
                    </p>
                  )}
                </div>
              </SettingsRow>

              <SettingsRow
                title={t("settings.deleteProject")}
                description={t("settings.deleteProjectDesc")}
                danger
              >
                <div className="flex justify-start md:justify-end">
                  <button
                    onClick={() => setShowDeleteConfirm(true)}
                    className="flex h-10 shrink-0 items-center gap-1.5 rounded-lg border border-destructive/30 px-4 text-sm text-destructive transition hover:bg-destructive/10"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    {t("common.delete")}
                  </button>
                </div>
              </SettingsRow>
            </div>
          )}

          {activeTab === "domain" && (
            <div className={`${!isPro ? "opacity-50 pointer-events-none" : ""}`}>
              {!isPro && (
                <div className="rounded-xl border border-border bg-background/60 px-5 py-4 flex items-center gap-3 mb-5">
                  <span className="text-[9px] font-mono uppercase tracking-wider bg-plasma text-white px-1.5 py-0.5 rounded shrink-0">
                    Pro
                  </span>
                  <span className="text-sm text-muted-foreground">
                    {t("settings.proUpgradeHint")}
                  </span>
                </div>
              )}

              {!activeDomain ? (
                <div className="border border-border rounded-xl bg-card">
                  <div className="px-6 py-8 border-b border-border">
                    <h2 className="text-base font-medium text-foreground">
                      {t("settings.customDomainTitle")}
                    </h2>
                    <p className="mt-1.5 text-sm text-muted-foreground leading-relaxed max-w-lg">
                      {t("settings.customDomainDesc")}
                    </p>
                  </div>
                  <div className="px-6 py-5 border-b border-border">
                    <label className="block text-sm font-medium text-foreground mb-2">
                      {t("settings.domainLabel")}
                    </label>
                    <div className="flex items-center gap-2">
                      <span className="text-sm text-muted-foreground font-mono shrink-0">
                        https://
                      </span>
                      <input
                        value={newDomain}
                        onChange={(e) => setNewDomain(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") handleAddDomain();
                        }}
                        placeholder="yourdomain.com"
                        disabled={addingDomain}
                        className="flex-1 h-10 px-3.5 rounded-lg border border-border bg-background/60 text-sm text-foreground outline-none transition focus:border-foreground/30 focus:ring-0 disabled:opacity-50"
                      />
                      <button
                        onClick={handleAddDomain}
                        disabled={!newDomain.trim() || addingDomain}
                        className="h-10 px-4 rounded-lg bg-foreground text-background text-sm font-medium shadow-[inset_0_1px_0_rgba(255,255,255,0.15)] hover:bg-foreground/90 transition disabled:opacity-40 flex items-center gap-1.5 shrink-0"
                      >
                        {addingDomain ? (
                          <>
                            <span className="h-3 w-3 rounded-full border border-background/30 border-t-transparent animate-spin" />
                            {t("settings.addingDomain")}
                          </>
                        ) : (
                          t("settings.add")
                        )}
                      </button>
                    </div>
                  </div>
                  <div className="px-6 py-6">
                    <DNSGuide copied={copied} setCopied={setCopied} />
                  </div>
                </div>
              ) : (
                <div className="space-y-5">
                  {/* Domain overview card */}
                  <div className="border border-border rounded-xl bg-card">
                    <div className="px-6 py-5 flex items-start justify-between gap-4">
                      <div className="flex items-start gap-4 min-w-0">
                        <div
                          className={`h-12 w-12 rounded-xl flex items-center justify-center shrink-0 ${
                            activeDomain.status === "active"
                              ? "bg-emerald-live/10"
                              : activeDomain.status === "failed"
                                ? "bg-destructive/10"
                                : "bg-amber-500/10"
                          }`}
                        >
                          {activeDomain.status === "active" ? (
                            <CheckCircle2 className="h-6 w-6 text-emerald-live" />
                          ) : activeDomain.status === "failed" ? (
                            <AlertCircle className="h-6 w-6 text-destructive" />
                          ) : (
                            <div className="relative flex items-center justify-center">
                              <span className="h-6 w-6 rounded-full border-2 border-amber-500/30 border-t-amber-500 animate-spin" />
                            </div>
                          )}
                        </div>
                        <div>
                          <div className="flex items-center gap-3 min-w-0">
                            <span className="text-lg font-medium tracking-tight text-foreground truncate">
                              {activeDomain.domain}
                            </span>
                            {activeDomain.status === "pending" && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-mono font-medium bg-amber-500/10 text-amber-600 border border-amber-500/20">
                                <span className="h-1.5 w-1.5 rounded-full bg-amber-500 animate-pulse" />
                                {t("settings.domainWaitingVerify")}
                              </span>
                            )}
                            {activeDomain.status === "active" && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-mono font-medium bg-emerald-live/10 text-emerald-live border border-emerald-live/20">
                                <span className="h-1.5 w-1.5 rounded-full bg-emerald-live" />
                                {t("settings.domainVerified")}
                              </span>
                            )}
                            {activeDomain.status === "failed" && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-mono font-medium bg-destructive/10 text-destructive border border-destructive/20">
                                <span className="h-1.5 w-1.5 rounded-full bg-destructive" />
                                {t("settings.domainVerifyFailed")}
                              </span>
                            )}
                          </div>
                          <p className="mt-1 text-sm text-muted-foreground break-words">
                            {activeDomain.status === "active"
                              ? t("settings.domainActiveDesc")
                              : activeDomain.status === "failed"
                                ? t("settings.domainFailedDesc")
                                : t("settings.domainPendingDesc")}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          onClick={handleVerifyDomain}
                          disabled={verifying}
                          className="h-9 px-3.5 rounded-lg border border-border text-sm text-foreground hover:bg-accent/40 transition disabled:opacity-40 flex items-center gap-1.5 shrink-0"
                        >
                          {verifying ? (
                            <>
                              <span className="h-3 w-3 rounded-full border border-foreground/30 border-t-transparent animate-spin" />
                              {t("settings.checking")}
                            </>
                          ) : (
                            <>
                              <RefreshCw className="h-3.5 w-3.5" />
                              {t("settings.checkStatus")}
                            </>
                          )}
                        </button>
                        <button
                          onClick={() => {
                            setDomainToRemove(activeDomain.domain);
                            setShowRemoveConfirm(true);
                          }}
                          disabled={removingDomain}
                          className="flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-border px-3.5 text-sm text-foreground transition hover:bg-accent/40 disabled:opacity-40"
                        >
                          {removingDomain && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                          {removingDomain ? t("settings.removing") : t("settings.remove")}
                        </button>
                      </div>
                    </div>
                    {verifyResult && (
                      <div
                        className={`px-6 py-3 border-t border-border text-sm flex items-start gap-2 ${
                          verifyResult.status === "active"
                            ? "text-emerald-live bg-emerald-live/5"
                            : "text-amber-600 bg-amber-500/5"
                        }`}
                      >
                        {verifyResult.status === "active" ? (
                          <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
                        ) : (
                          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                        )}
                        <div>
                          {verifyResult.status === "active"
                            ? t("settings.domainVerifySuccess")
                            : verifyResult.status === "failed"
                              ? t("settings.domainVerifyFailedDetail", {
                                  errors:
                                    verifyResult.verification_errors?.join("；") ||
                                    t("settings.dnsNotDetected"),
                                })
                              : t("settings.sslStatus", {
                                  status:
                                    verifyResult.ssl_status || t("settings.domainWaitingVerify"),
                                })}
                        </div>
                      </div>
                    )}
                  </div>
                  <DNSGuide copied={copied} setCopied={setCopied} />
                </div>
              )}
            </div>
          )}
        </div>
        <SiteFooter />
      </div>

      <ConfirmDialog
        open={showRemoveConfirm}
        title={t("settings.confirmRemoveDomain")}
        description={t("settings.confirmRemoveDomainDesc", { domain: domainToRemove })}
        confirmText={t("settings.confirmRemove")}
        loading={removingDomain}
        onConfirm={() => {
          if (domainToRemove) handleRemoveDomain(domainToRemove);
        }}
        onCancel={() => setShowRemoveConfirm(false)}
      />

      <ConfirmDialog
        open={showSubdomainUnbindConfirm}
        title={t("settings.confirmUnbindSubdomain")}
        description={t("settings.confirmUnbindSubdomainDesc", {
          subdomain: project.custom_subdomain,
          domain: BASE_DOMAIN,
        })}
        confirmText={t("settings.confirmUnbind")}
        loading={savingSubdomain}
        danger={false}
        onConfirm={handleUnbindSubdomain}
        onCancel={() => setShowSubdomainUnbindConfirm(false)}
      />

      <ConfirmDialog
        open={showDeleteConfirm}
        title={t("settings.confirmDeleteProject")}
        description={t("settings.confirmDeleteProjectDesc", { name: project.name })}
        confirmText={t("settings.confirmDelete")}
        loading={deleting}
        onConfirm={handleDeleteProject}
        onCancel={() => setShowDeleteConfirm(false)}
      />
    </div>
  );
}
