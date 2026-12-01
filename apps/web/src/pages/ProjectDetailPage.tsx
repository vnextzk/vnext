import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  Copy,
  Edit3,
  ExternalLink,
  Loader2,
  Play,
  Power,
  RotateCw,
  Settings,
  Undo2,
  Upload,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import { Breadcrumbs } from "../components/breadcrumbs.js";
import { DeployDialog } from "../components/deploy-dialog.js";
import { Nav } from "../components/nav.js";
import { apiGet, apiPatch, apiPost } from "../lib/api.js";
import { useAuth } from "../lib/auth.js";
import { relativeTime, formatDateTime } from "../lib/format.js";

/* ---------- Types ---------- */

type ProjectDetail = {
  id: string;
  name: string;
  url: string;
  custom_subdomain: string | null;
  platform_url: string | null;
  random_url: string;
  status: string;
  route_status: string;
  is_online: boolean;
  current_deployment_id: string | null;
  previous_deployment_id: string | null;
  today_html_pv: number;
  total_html_pv: number;
};

type DeploymentItem = {
  id: string;
  status: string;
  source: string;
  url: string | null;
  error_code: string | null;
  error_message: string | null;
  created_at: string;
  finished_at: string | null;
  can_rollback: boolean;
};

type DeploymentsResponse = { items: DeploymentItem[] };

type CustomDomainItem = {
  id: string;
  domain: string;
  status: string;
  created_at: string;
};

type DomainsResponse = { items: CustomDomainItem[] };

/* ---------- Helpers ---------- */

const pipelineStepKeys = [
  { key: "uploading", labelKey: "project.pipeline.uploaded" },
  { key: "pending", labelKey: "project.pipeline.pending" },
  { key: "validating", labelKey: "project.pipeline.validating" },
  { key: "deploying", labelKey: "project.pipeline.deploying" },
  { key: "success", labelKey: "project.pipeline.success" },
];

function statusToStepIndex(status: string): number {
  const idx = pipelineStepKeys.findIndex((s) => s.key === status);
  return idx >= 0 ? idx : -1;
}

function deploymentErrorText(
  deployment: DeploymentItem | null,
  t: (key: string, opts?: Record<string, unknown>) => string,
) {
  if (!deployment || deployment.status !== "failed") return null;
  if (deployment.error_message) return deployment.error_message;

  switch (deployment.error_code) {
    case "TOO_MANY_FILES":
      return t("project.error.tooManyFiles");
    case "route_check_failed":
    case "ROUTE_CHECK_FAILED":
      return t("project.error.routeCheckFailed");
    case "validation_failed":
    case "VALIDATION_FAILED":
      return t("project.error.validationFailed");
    case "deploy_failed":
    case "DEPLOY_FAILED":
      return t("project.error.deployFailed");
    default:
      return deployment.error_code
        ? t("project.error.deployFailedCode", { code: deployment.error_code })
        : t("project.error.deployFailedGeneric");
  }
}

function hostnameFromUrl(value: string): string {
  try {
    return new URL(value).hostname;
  } catch {
    return value.replace(/^https?:\/\//, "").replace(/[/?#].*$/, "");
  }
}

/* ---------- Skeleton ---------- */

function DetailSkeleton() {
  return (
    <div className="min-h-screen bg-background text-foreground relative animate-pulse">
      <div className="fixed inset-0 bg-microdots pointer-events-none" />
      <div className="fixed inset-0 cockpit-vignette pointer-events-none" />
      <div className="relative">
        <Nav />
        <div className="mx-auto max-w-7xl px-6 pt-8 pb-5 space-y-4">
          <div className="h-3 w-64 rounded bg-muted/60" />
          <div className="flex items-center gap-3">
            <div className="h-10 w-48 rounded-lg bg-muted/60" />
            <div className="h-10 w-24 rounded-md bg-muted/60" />
            <div className="h-10 flex-1 rounded-md bg-muted/60" />
          </div>
        </div>
        <div className="mx-auto max-w-7xl px-6 grid lg:grid-cols-[7fr_3fr] gap-5">
          <div className="aspect-[16/10] rounded-2xl bg-muted/60" />
          <div className="space-y-3">
            <div className="h-28 rounded-xl bg-muted/60" />
            <div className="h-28 rounded-xl bg-muted/60" />
            <div className="h-28 rounded-xl bg-muted/60" />
          </div>
        </div>
      </div>
    </div>
  );
}

/* ---------- Status Dot ---------- */

function StatusDot({ isOnline, isDeploying }: { isOnline: boolean; isDeploying: boolean }) {
  if (isDeploying) {
    return (
      <span className="relative flex h-2 w-2">
        <span className="absolute inset-0 rounded-full bg-plasma" />
        <span className="absolute inset-0 rounded-full bg-plasma blur-sm opacity-50 animate-ping" />
      </span>
    );
  }
  if (isOnline) {
    return (
      <span className="relative flex h-2 w-2">
        <span className="absolute inset-0 rounded-full bg-emerald-live live-dot" />
        <span className="absolute inset-0 rounded-full bg-emerald-live blur-sm opacity-50" />
      </span>
    );
  }
  return <span className="h-2 w-2 rounded-full bg-muted-foreground" />;
}

/* ---------- Pipeline ---------- */

function Pipeline({ status }: { status: string }) {
  const { t } = useTranslation();
  const currentIdx = statusToStepIndex(status);
  const isFailed = status === "failed";

  return (
    <div className="relative">
      <div className="absolute left-0 right-0 top-3 h-px bg-border" />
      {currentIdx >= 0 && !isFailed && (
        <div
          className="absolute left-0 top-3 h-px bg-plasma transition-all duration-500"
          style={{ width: `${((currentIdx + 1) / pipelineStepKeys.length) * 100}%` }}
        />
      )}
      <div className="relative grid grid-cols-5 gap-1">
        {pipelineStepKeys.map((step, i) => {
          const done = !isFailed && currentIdx >= 0 && i <= currentIdx;
          const current = !isFailed && currentIdx >= 0 && i === currentIdx;
          const failed = isFailed && i === Math.min(currentIdx, pipelineStepKeys.length - 2);
          return (
            <div key={step.key} className="flex flex-col items-center gap-2">
              <div
                className={`h-6 w-6 rounded-full flex items-center justify-center ${
                  failed
                    ? "bg-destructive text-white"
                    : done && !current
                      ? "bg-plasma text-white shadow-[0_0_0_3px_color-mix(in_oklab,var(--plasma)_18%,transparent)]"
                      : current
                        ? "bg-plasma text-white shadow-[0_0_0_3px_color-mix(in_oklab,var(--plasma)_18%,transparent)]"
                        : "tactile"
                }`}
              >
                {failed ? (
                  <span className="text-[10px] font-bold">!</span>
                ) : done ? (
                  <CheckCircle2 className="h-3 w-3" />
                ) : (
                  <Circle className="h-3 w-3" />
                )}
              </div>
              <span
                className={`font-mono text-[9px] uppercase tracking-wider ${current ? "text-plasma font-semibold" : "text-muted-foreground"}`}
              >
                {t(step.labelKey)}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ---------- Preview Pane ---------- */

function PreviewPane({
  project,
  latestStatus,
}: { project: ProjectDetail; latestStatus: string | null }) {
  const { t } = useTranslation();
  const isDeploying =
    latestStatus &&
    statusToStepIndex(latestStatus) >= 0 &&
    latestStatus !== "success" &&
    latestStatus !== "failed";
  const isOffline = project.current_deployment_id && !project.is_online;

  let content: React.ReactNode;
  if (isDeploying) {
    content = (
      <div className="flex flex-col items-center gap-3">
        <div className="h-8 w-8 rounded-full border-2 border-plasma border-r-transparent animate-spin" />
        <span className="font-mono text-xs text-muted-foreground">
          {t("common.status.deploying")}...
        </span>
      </div>
    );
  } else if (isOffline) {
    content = (
      <div className="flex flex-col items-center gap-2">
        <Power className="h-6 w-6 text-muted-foreground" />
        <span className="font-mono text-xs text-muted-foreground">{t("project.siteOffline")}</span>
      </div>
    );
  } else if (project.current_deployment_id) {
    content = (
      <div className="h-full w-full relative group">
        <div className="h-full w-full pointer-events-none">
          <iframe
            src={project.url}
            className="h-full w-full"
            title="site preview"
            sandbox="allow-scripts allow-same-origin"
          />
        </div>
        <div className="absolute inset-0 pointer-events-none bg-gradient-to-t from-black/25 via-black/5 to-transparent overlay-breathe transition-all duration-1000 ease-in-out group-hover:from-black/20 group-hover:via-black/0" />
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            backdropFilter: "blur(2px)",
            WebkitMaskImage: "linear-gradient(to top, black 20%, transparent 60%)",
            maskImage: "linear-gradient(to top, black 20%, transparent 60%)",
          }}
        />
        <div className="absolute inset-0 pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-300 bg-[radial-gradient(ellipse_at_center,transparent_30%,black/20)] backdrop-blur-sm" />
        <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity duration-200">
          <a
            href={project.url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-foreground px-3.5 text-xs font-medium text-background shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_10px_30px_-10px_rgba(0,0,0,0.45)] transition-all duration-[220ms] ease-[cubic-bezier(0.16,1,0.3,1)] hover:-translate-y-[1px] active:translate-y-0 active:scale-[.985]"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            {t("project.openSite")}
          </a>
        </div>
      </div>
    );
  } else {
    content = (
      <div className="flex flex-col items-center gap-3">
        <Upload className="h-6 w-6 text-muted-foreground" />
        <span className="font-mono text-xs text-muted-foreground">
          {t("common.status.deploying")}...
        </span>
      </div>
    );
  }

  return (
    <div className="tactile-elevated rounded-2xl overflow-hidden">
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-border bg-surface/60">
        <div className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-border-strong" />
          <span className="h-2.5 w-2.5 rounded-full bg-border-strong" />
          <span className="h-2.5 w-2.5 rounded-full bg-border-strong" />
        </div>
        <div className="font-mono text-[10px] text-muted-foreground uppercase tracking-wider">
          production preview
        </div>
        <div className="font-mono text-[10px] text-muted-foreground">
          {project.current_deployment_id ? "1440 x 900" : "—"}
        </div>
      </div>
      <div className="relative bg-surface aspect-[16/10] flex items-center justify-center overflow-hidden">
        <div className="absolute inset-0 bg-microgrid opacity-90" />
        <div
          className="absolute inset-0"
          style={{
            background:
              "radial-gradient(ellipse at 50% 50%, transparent 30%, color-mix(in oklab, var(--background) 60%, transparent))",
          }}
        />
        <div className="relative z-10 w-full h-full flex items-center justify-center">
          {content}
        </div>
        {["top-3 left-3", "top-3 right-3", "bottom-3 left-3", "bottom-3 right-3"].map((c) => (
          <span
            key={c}
            className={`absolute ${c} h-3 w-3 border-foreground/40`}
            style={{
              borderTopWidth: c.includes("top") ? 1 : 0,
              borderBottomWidth: c.includes("bottom") ? 1 : 0,
              borderLeftWidth: c.includes("left") ? 1 : 0,
              borderRightWidth: c.includes("right") ? 1 : 0,
            }}
          />
        ))}
      </div>
    </div>
  );
}

/* ---------- Side Panel ---------- */

function SidePanel({
  project,
  domains,
  latestStatus,
  latestDeployment,
  userPlan,
  onReDeploy,
  onRollback,
  onToggleOnline,
  togglingOnline,
}: {
  project: ProjectDetail;
  domains: CustomDomainItem[];
  latestStatus: string | null;
  latestDeployment: DeploymentItem | null;
  userPlan: string;
  onReDeploy: () => void;
  onRollback: () => void;
  onToggleOnline: () => void;
  togglingOnline: boolean;
}) {
  const { t } = useTranslation();
  const hasDeployment = !!project.current_deployment_id;
  const isPro = userPlan === "pro";
  const isDeploying =
    latestStatus &&
    statusToStepIndex(latestStatus) >= 0 &&
    latestStatus !== "success" &&
    latestStatus !== "failed";

  const lastDeployed = relativeTime(
    latestDeployment?.finished_at ?? latestDeployment?.created_at ?? null,
  );
  const latestError = deploymentErrorText(latestDeployment, t);
  const primaryHost = hostnameFromUrl(project.url);
  const domainRows = [
    ...domains.map((domain) => ({
      id: domain.id,
      label: t("project.domainCustom"),
      host: domain.domain,
      url: `https://${domain.domain}`,
      status:
        domain.status === "active"
          ? t("project.domainActive")
          : domain.status === "pending"
            ? t("project.domainPending")
            : t("project.domainError"),
      statusClass:
        domain.status === "active"
          ? "text-emerald-live"
          : domain.status === "pending"
            ? "text-muted-foreground"
            : "text-destructive",
    })),
    ...(project.platform_url
      ? [
          {
            id: "platform",
            label: t("project.domainPlatform"),
            host: hostnameFromUrl(project.platform_url),
            url: project.platform_url,
            status: t("project.domainBound"),
            statusClass: "text-muted-foreground",
          },
        ]
      : []),
    {
      id: "random",
      label: t("project.domainDefault"),
      host: hostnameFromUrl(project.random_url),
      url: project.random_url,
      status: t("project.domainSystemAssigned"),
      statusClass: "text-muted-foreground",
    },
  ];

  return (
    <div className="space-y-4">
      {(hasDeployment || latestStatus) && (
        <div className="tactile rounded-xl p-4">
          <div className="flex items-center justify-between mb-4">
            <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
              {t("project.deployPipeline")}
            </div>
            {isDeploying && (
              <span className="font-mono text-[10px] text-plasma">{t("project.deploying")}</span>
            )}
            {latestStatus === "failed" && (
              <span className="font-mono text-[10px] text-destructive">{t("project.failed")}</span>
            )}
          </div>
          <Pipeline status={latestStatus ?? "pending"} />
          {latestError && (
            <div className="mt-4 rounded-lg border border-destructive/25 bg-destructive/10 px-3 py-2">
              <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-destructive/80">
                {t("project.failureReason")}
              </div>
              <p className="mt-1 text-xs leading-5 text-destructive">{latestError}</p>
            </div>
          )}

          <div className="mt-5 grid grid-cols-3 gap-2">
            <button
              onClick={onReDeploy}
              className="h-9 rounded-md bg-foreground text-background text-xs font-mono flex items-center justify-center gap-1.5 hover:bg-foreground/90 shadow-[inset_0_1px_0_rgba(255,255,255,0.15)] transition"
            >
              <RotateCw className="h-3 w-3" /> {t("project.redeploy")}
            </button>
            <button
              onClick={onRollback}
              disabled={!isPro}
              className={`h-9 rounded-md tactile text-xs font-mono flex items-center justify-center gap-1.5 relative transition ${
                isPro ? "hover:border-border-strong" : "opacity-40 cursor-not-allowed"
              }`}
            >
              <Undo2 className="h-3 w-3" /> {t("project.rollback")}
              {!isPro && (
                <span className="absolute -top-1.5 -right-1.5 text-[8px] font-mono uppercase tracking-wider bg-plasma text-white px-1 py-px rounded">
                  Pro
                </span>
              )}
            </button>
            {hasDeployment && (
              <button
                onClick={onToggleOnline}
                disabled={togglingOnline}
                className={`h-9 rounded-md tactile text-xs font-mono flex items-center justify-center gap-1.5 hover:border-border-strong transition whitespace-nowrap ${
                  togglingOnline ? "opacity-50" : ""
                }`}
              >
                {project.is_online ? (
                  <>
                    {togglingOnline ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Power className="h-3 w-3" />
                    )}
                    {togglingOnline ? t("project.processing") : t("project.offlineSite")}
                  </>
                ) : (
                  <>
                    {togglingOnline ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Play className="h-3 w-3" />
                    )}
                    {togglingOnline ? t("project.processing") : t("project.restoreOnline")}
                  </>
                )}
              </button>
            )}
          </div>
          <div className="mt-3 pt-3 border-t border-border/60 flex justify-end">
            <Link
              to={`/projects/${project.id}/settings`}
              className="flex items-center gap-2 text-[11px] font-mono text-muted-foreground hover:text-foreground transition"
            >
              <Settings className="h-3 w-3" />
              {t("project.projectSettings")}
            </Link>
          </div>
        </div>
      )}

      <div className="tactile rounded-xl p-4">
        <div className="grid grid-cols-2 gap-4">
          <div>
            <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
              {t("project.todayVisits")}
            </div>
            <div className="mt-1 font-mono text-2xl font-normal tracking-tight">
              {project.today_html_pv.toLocaleString()}
            </div>
          </div>
          <div>
            <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
              {t("project.totalVisits")}
            </div>
            <div className="mt-1 font-mono text-2xl font-normal tracking-tight">
              {project.total_html_pv.toLocaleString()}
            </div>
          </div>
        </div>
        <div className="mt-3 pt-3 border-t border-border/60 flex items-center justify-between">
          <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
            {t("project.lastDeploy")}
          </span>
          <span className="font-mono text-xs font-normal tracking-tight text-foreground">
            {latestDeployment ? lastDeployed : t("common.never")}
          </span>
        </div>
        {latestError && (
          <div className="mt-3 rounded-lg border border-destructive/20 bg-destructive/10 px-3 py-2 text-xs leading-5 text-destructive">
            {latestError}
          </div>
        )}
      </div>

      <div className="tactile rounded-xl p-4">
        <div className="flex items-center justify-between">
          <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
            {t("project.domains")}
          </div>
          <Link
            to={`/projects/${project.id}/settings`}
            className="text-[11px] font-mono text-muted-foreground hover:text-foreground transition"
          >
            {t("project.manage")}
          </Link>
        </div>
        <div className="mt-3 divide-y divide-border/50">
          {domainRows.map((domain) => {
            const isPrimary = domain.host === primaryHost;
            return (
              <div key={domain.id} className="group py-3 first:pt-0 last:pb-0">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs text-foreground truncate">
                        {domain.host}
                      </span>
                      {isPrimary && (
                        <span className="shrink-0 rounded-full border border-plasma/30 bg-plasma/10 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.12em] text-plasma">
                          {t("project.primaryDomain")}
                        </span>
                      )}
                    </div>
                    <div className="mt-1 flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
                      <span>{domain.label}</span>
                      <span className="text-border">/</span>
                      <span className={domain.statusClass}>{domain.status}</span>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1 opacity-50 transition group-hover:opacity-100">
                    <button
                      onClick={() => {
                        navigator.clipboard.writeText(domain.url);
                        toast.success(t("project.copyDomain"));
                      }}
                      className="h-7 w-7 rounded-md hover:bg-accent/60 flex items-center justify-center transition text-muted-foreground hover:text-foreground"
                      aria-label={t("common.copy")}
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                    <a
                      href={domain.url}
                      target="_blank"
                      rel="noreferrer"
                      className="h-7 w-7 rounded-md hover:bg-accent/60 flex items-center justify-center transition text-muted-foreground hover:text-foreground"
                      aria-label={t("project.openSite")}
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/* ---------- Header ---------- */

function ProjectHeader({
  project,
  versionLabel,
  isDeploying,
  onNameChange,
  savingName,
}: {
  project: ProjectDetail;
  versionLabel: string | null;
  isDeploying: boolean;
  onNameChange: (name: string) => void;
  savingName: boolean;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(project.name);
  const [copied, setCopied] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setName(project.name);
  }, [project.name]);

  const hasDeployment = !!project.current_deployment_id;
  const isOnline = hasDeployment && project.is_online;

  const saveName = () => {
    const trimmed = name.trim();
    if (trimmed && trimmed !== project.name) {
      onNameChange(trimmed);
    } else {
      setName(project.name);
    }
    setEditing(false);
  };

  return (
    <div className="mx-auto max-w-7xl px-6 pt-8 pb-5">
      <div className="mb-4">
        <Breadcrumbs
          items={[
            { label: t("nav.dashboard"), to: "/dashboard" },
            { label: t("dashboard.breadcrumb.projectList"), to: "/dashboard" },
            { label: project.name },
          ]}
        />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1.5 px-1">
          {editing ? (
            <input
              ref={inputRef}
              value={name}
              onChange={(e) => setName(e.target.value)}
              onBlur={saveName}
              disabled={savingName}
              onKeyDown={(e) => {
                if (e.key === "Enter") saveName();
                if (e.key === "Escape") {
                  setName(project.name);
                  setEditing(false);
                }
              }}
              className="bg-transparent outline-none text-base font-medium tracking-tight min-w-[180px]"
            />
          ) : (
            <>
              <span
                onClick={() => {
                  setEditing(true);
                  setTimeout(() => inputRef.current?.focus(), 0);
                }}
                className="text-base font-medium tracking-tight cursor-pointer"
              >
                {name}
              </span>
              <button
                onClick={() => {
                  setEditing(true);
                  setTimeout(() => inputRef.current?.focus(), 0);
                }}
                disabled={savingName}
                className="h-6 w-6 rounded flex items-center justify-center text-muted-foreground/40 hover:text-muted-foreground transition"
              >
                {savingName ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Edit3 className="h-3 w-3" />
                )}
              </button>
            </>
          )}
        </div>

        <div className="flex items-center gap-1.5 h-7 px-2.5 rounded-md bg-muted/30">
          <StatusDot isOnline={isOnline} isDeploying={isDeploying} />
          <span
            className={`text-[11px] font-mono font-medium ${
              isDeploying ? "text-plasma" : isOnline ? "text-emerald-live" : "text-muted-foreground"
            }`}
          >
            {isDeploying
              ? t("common.status.deploying")
              : isOnline
                ? "LIVE"
                : t("common.status.offline")}
          </span>
        </div>

        {hasDeployment && (
          <div className="flex-1 min-w-[220px] flex items-center gap-1.5 h-7 px-2.5 rounded-md bg-muted/30 font-mono text-[11px]">
            <span className="text-muted-foreground/60">https://</span>
            <span className="text-foreground truncate">
              {project.url.replace(/^https?:\/\//, "")}
            </span>
            <span className="flex items-center gap-px ml-1">
              <button
                onClick={() => {
                  navigator.clipboard.writeText(project.url);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1500);
                }}
                className="h-6 w-6 rounded hover:bg-accent/60 flex items-center justify-center transition text-muted-foreground/50 hover:text-muted-foreground"
              >
                {copied ? (
                  <span className="text-[8px] text-plasma font-mono">OK</span>
                ) : (
                  <Copy className="h-3 w-3" />
                )}
              </button>
              <a
                href={project.url}
                target="_blank"
                rel="noreferrer"
                className="h-6 w-6 rounded hover:bg-accent/60 flex items-center justify-center transition text-muted-foreground/50 hover:text-muted-foreground"
              >
                <ExternalLink className="h-3 w-3" />
              </a>
            </span>
          </div>
        )}

        {versionLabel && (
          <div className="h-7 px-2.5 rounded-md bg-muted/30 text-[11px] font-mono flex items-center gap-1.5">
            <span className="text-foreground/80">{versionLabel}</span>
            {isDeploying && <span className="h-1.5 w-1.5 rounded-full bg-plasma live-dot" />}
          </div>
        )}

        <Link
          to={`/projects/${project.id}/settings`}
          className="h-7 w-7 rounded-md hover:bg-accent/60 flex items-center justify-center text-muted-foreground/40 hover:text-muted-foreground transition"
          aria-label={t("settings.title")}
        >
          <Settings className="h-3.5 w-3.5" />
        </Link>
      </div>
    </div>
  );
}

/* ---------- Logs Drawer ---------- */

function LogsDrawer() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);

  return (
    <div
      className={`fixed left-0 right-0 z-30 transition-all duration-300 ${open ? "inset-x-0 top-1/5 bottom-0" : "bottom-0 left-0 right-0"}`}
    >
      <div className="mx-auto max-w-7xl px-6 h-full flex flex-col justify-end">
        <div
          className={`border border-border bg-background/80 backdrop-blur-md rounded-t-2xl rounded-b-none border-b-0 shadow-[0_-4px_20px_-8px_rgba(0,0,0,0.08)] ${open ? "h-full flex flex-col" : ""}`}
        >
          <button
            onClick={() => setOpen(!open)}
            className="flex w-full items-center justify-between px-5 py-2.5 transition hover:bg-accent/30 rounded-t-2xl shrink-0"
          >
            <span className="text-xs font-mono text-muted-foreground tracking-wide">
              {t("project.logs")}
            </span>
            {open ? (
              <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
            ) : (
              <ChevronUp className="h-3.5 w-3.5 text-muted-foreground" />
            )}
          </button>

          {open && (
            <div className="border-t border-border/60 flex-1 flex items-center justify-center">
              <span className="text-xs text-muted-foreground">{t("project.logsComingSoon")}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ---------- Rollback Dialog ---------- */

function RollbackDialog({
  open,
  onClose,
  projectId,
  onRolledBack,
}: {
  open: boolean;
  onClose: () => void;
  projectId: string;
  onRolledBack: () => void;
}) {
  const { t } = useTranslation();
  const [deployments, setDeployments] = useState<DeploymentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<string | null>(null);
  const [rollingBack, setRollingBack] = useState(false);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    setSelected(null);
    apiGet<DeploymentsResponse>(`/api/projects/${projectId}/deployments`)
      .then((data) => setDeployments(data.items))
      .catch(() => toast.error(t("project.toast.getDeploymentsFailed")))
      .finally(() => setLoading(false));
  }, [open, projectId, t]);

  const handleRollback = async () => {
    if (!selected || rollingBack) return;
    setRollingBack(true);
    try {
      await apiPost(`/api/projects/${projectId}/rollback`, { target_deployment_id: selected });
      toast.success(t("project.toast.rollbackSuccess"));
      onRolledBack();
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("project.toast.rollbackFailed"));
    } finally {
      setRollingBack(false);
    }
  };

  if (!open) return null;

  const rollbackTargets = deployments
    .filter((d) => d.can_rollback)
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full max-w-md mx-4 rounded-2xl border border-border bg-card tactile-elevated shadow-[0_25px_80px_-16px_rgba(0,0,0,0.5)]">
        <div className="px-5 py-4 border-b border-border">
          <h3 className="text-sm font-semibold tracking-tight text-foreground">
            {t("project.rollbackDialogTitle")}
          </h3>
        </div>
        <div className="p-4 max-h-[320px] overflow-y-auto space-y-2">
          {loading ? (
            <div className="flex justify-center py-8">
              <div className="h-6 w-6 rounded-full border-2 border-plasma border-r-transparent animate-spin" />
            </div>
          ) : rollbackTargets.length === 0 ? (
            <p className="text-center text-xs text-muted-foreground py-8">
              {t("project.noRollbackTargets")}
            </p>
          ) : (
            rollbackTargets.map((dep, i) => {
              const versionNumber = rollbackTargets.length - i;
              const isCurrent = dep.id === deployments.find((d) => d.can_rollback)?.id && i === 0;
              return (
                <button
                  key={dep.id}
                  onClick={() => setSelected(dep.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-left transition ${
                    selected === dep.id
                      ? "bg-plasma/10 border border-plasma/30"
                      : "hover:bg-accent border border-transparent"
                  }`}
                >
                  <div
                    className={`h-5 w-5 rounded-full border-2 flex items-center justify-center ${
                      selected === dep.id ? "border-plasma" : "border-border-strong"
                    }`}
                  >
                    {selected === dep.id && <div className="h-2.5 w-2.5 rounded-full bg-plasma" />}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-medium text-foreground">
                        v{versionNumber}
                      </span>
                      {isCurrent && (
                        <span className="text-[9px] font-mono text-muted-foreground border border-border px-1 rounded">
                          {t("project.current")}
                        </span>
                      )}
                    </div>
                    <div className="font-mono text-[10px] text-muted-foreground mt-0.5">
                      {dep.source === "web" ? "zip" : dep.source} ·{" "}
                      {formatDateTime(dep.finished_at ?? dep.created_at)}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
        <div className="flex items-center justify-end gap-2 px-5 py-3 border-t border-border">
          <button
            onClick={onClose}
            disabled={rollingBack}
            className="h-9 px-3.5 rounded-md tactile text-xs font-mono hover:border-border-strong transition"
          >
            {t("common.cancel")}
          </button>
          <button
            onClick={handleRollback}
            disabled={!selected || rollingBack}
            className="h-9 px-3.5 rounded-md bg-foreground text-background text-xs font-mono shadow-[inset_0_1px_0_rgba(255,255,255,0.15)] hover:bg-foreground/90 transition disabled:opacity-40 inline-flex items-center gap-1.5"
          >
            {rollingBack && <Loader2 className="h-3 w-3 animate-spin" />}
            {rollingBack ? t("project.rollbackInProgress") : t("project.rollbackToThis")}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ---------- Page ---------- */

export function ProjectDetailPage() {
  const { t } = useTranslation();
  const { projectId } = useParams<{ projectId: string }>();
  const { user } = useAuth();
  const navigate = useNavigate();

  const [project, setProject] = useState<ProjectDetail | null>(null);
  const [deployments, setDeployments] = useState<DeploymentItem[]>([]);
  const [domains, setDomains] = useState<CustomDomainItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [showDeploy, setShowDeploy] = useState(false);
  const [showRollback, setShowRollback] = useState(false);
  const [savingName, setSavingName] = useState(false);
  const [togglingOnline, setTogglingOnline] = useState(false);

  /* ---------- Data fetching ---------- */

  const fetchData = useCallback(async () => {
    if (!projectId) return;
    setLoading(true);
    try {
      const [proj, deploys, domainData] = await Promise.all([
        apiGet<ProjectDetail>(`/api/projects/${projectId}`),
        apiGet<DeploymentsResponse>(`/api/projects/${projectId}/deployments`),
        apiGet<DomainsResponse>(`/api/projects/${projectId}/domains`).catch(() => ({ items: [] })),
      ]);
      setProject(proj);
      setDeployments(deploys.items);
      setDomains(domainData.items);
    } catch (err) {
      toast.error(t("project.toast.loadDetailFailed"));
      navigate("/dashboard");
    } finally {
      setLoading(false);
    }
  }, [projectId, navigate, t]);

  const silentRefresh = useCallback(async () => {
    if (!projectId) return;
    try {
      const [proj, deploys, domainData] = await Promise.all([
        apiGet<ProjectDetail>(`/api/projects/${projectId}`),
        apiGet<DeploymentsResponse>(`/api/projects/${projectId}/deployments`),
        apiGet<DomainsResponse>(`/api/projects/${projectId}/domains`).catch(() => ({ items: [] })),
      ]);
      setProject(proj);
      setDeployments(deploys.items);
      setDomains(domainData.items);
    } catch {
      /* silent */
    }
  }, [projectId]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  /* ---------- Actions ---------- */

  const handleNameChange = async (name: string) => {
    if (!projectId || savingName) return;
    setSavingName(true);
    try {
      await apiPatch(`/api/projects/${projectId}`, { name });
      setProject((prev) => (prev ? { ...prev, name } : null));
      toast.success(t("project.toast.nameUpdated"));
    } catch {
      toast.error(t("project.toast.nameUpdateFailed"));
    } finally {
      setSavingName(false);
    }
  };

  const handleToggleOnline = async () => {
    if (!projectId || !project) return;
    setTogglingOnline(true);
    try {
      if (project.is_online) {
        const result = await apiPost<{ is_online: boolean }>(
          `/api/projects/${projectId}/offline`,
          {},
        );
        setProject((prev) => (prev ? { ...prev, is_online: result.is_online } : null));
        toast.success(t("project.toast.siteOfflineSuccess"));
      } else {
        const result = await apiPost<{ is_online: boolean }>(
          `/api/projects/${projectId}/online`,
          {},
        );
        setProject((prev) => (prev ? { ...prev, is_online: result.is_online } : null));
        toast.success(t("project.toast.siteOnlineSuccess"));
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("project.toast.operationFailed"));
    } finally {
      setTogglingOnline(false);
    }
  };

  const latestStatus = deployments.length > 0 ? deployments[0].status : null;
  const isDeploying =
    latestStatus !== null &&
    statusToStepIndex(latestStatus) >= 0 &&
    latestStatus !== "success" &&
    latestStatus !== "failed";

  const versionLabel = (() => {
    if (!deployments.length) return null;
    const latest = deployments[0];
    const total = deployments.length;
    const time = relativeTime(latest.finished_at ?? latest.created_at);
    if (latest.status === "success") {
      return `v${total} · ${latest.source === "web" ? "zip" : latest.source} · ${time}`;
    }
    if (latest.status === "failed") {
      const prevSuccess = deployments.find((d) => d.status === "success" && d.id !== latest.id);
      if (prevSuccess) {
        return t("project.versionFailed", { version: deployments.indexOf(prevSuccess) + 1, time });
      }
      return t("project.failed");
    }
    return `${latest.source === "web" ? "zip" : latest.source} · ${time}`;
  })();

  /* ---------- Render ---------- */

  if (loading || !project) return <DetailSkeleton />;

  return (
    <div className="min-h-screen bg-background text-foreground relative">
      <div className="fixed inset-0 bg-microdots pointer-events-none" />
      <div className="fixed inset-0 cockpit-vignette pointer-events-none" />

      <div className="relative pb-20">
        <Nav />

        <ProjectHeader
          project={project}
          versionLabel={versionLabel}
          isDeploying={isDeploying}
          onNameChange={handleNameChange}
          savingName={savingName}
        />

        <main className="mx-auto max-w-7xl px-6">
          <div className="grid lg:grid-cols-[7fr_3fr] gap-5">
            <PreviewPane project={project} latestStatus={latestStatus} />
            <SidePanel
              project={project}
              domains={domains}
              latestStatus={latestStatus}
              latestDeployment={deployments[0] ?? null}
              userPlan={user?.plan ?? "free"}
              onReDeploy={() => setShowDeploy(true)}
              onRollback={() => setShowRollback(true)}
              onToggleOnline={handleToggleOnline}
              togglingOnline={togglingOnline}
            />
          </div>
        </main>

        <LogsDrawer />
      </div>

      <DeployDialog
        key={String(showDeploy)}
        open={showDeploy}
        onClose={() => setShowDeploy(false)}
        onDeployed={() => {
          silentRefresh();
        }}
        initialProjectId={projectId}
        initialName={project.name}
      />

      <RollbackDialog
        open={showRollback}
        onClose={() => setShowRollback(false)}
        projectId={project.id}
        onRolledBack={silentRefresh}
      />
    </div>
  );
}
