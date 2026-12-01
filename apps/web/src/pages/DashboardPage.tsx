import {
  ArrowUpRight,
  ChevronRight,
  Copy,
  Plus,
  Upload,
} from "lucide-react";
import { type MouseEvent, useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Breadcrumbs } from "../components/breadcrumbs.js";
import { CommunityEntryCompact } from "../components/community-entry.js";
import { DeployDialog } from "../components/deploy-dialog.js";
import { Nav } from "../components/nav.js";
import { SiteFooter } from "../components/site-footer.js";
import { apiGet } from "../lib/api.js";
import { useAuth } from "../lib/auth.js";
import { relativeTime } from "../lib/format.js";

/* ---------- Types ---------- */

type ApiProject = {
  id: string;
  name: string;
  url: string;
  status: string;
  is_online: boolean;
  today_html_pv: number;
  last_deployed_at: string | null;
};

type PlanInfo = {
  code: string;
  name: string;
  project_limit: number;
};

/* ---------- Skeleton ---------- */

function ProjectSkeleton() {
  return (
    <div className="flex flex-col rounded-xl border border-border bg-card animate-pulse">
      <div className="px-5 pb-3 pt-5">
        <div className="h-5 w-36 rounded bg-muted" />
      </div>
      <div className="space-y-3 px-5 pb-5">
        <div className="h-9 rounded-lg bg-muted/60" />
        <div className="flex items-baseline justify-between pt-1">
          <div className="h-3 w-28 rounded bg-muted/60" />
          <div className="h-5 w-16 rounded bg-muted" />
        </div>
      </div>
      <div className="h-px w-full bg-border/60" />
      <div className="px-5 py-3">
        <div className="h-3 w-40 rounded bg-muted/60" />
      </div>
    </div>
  );
}

function ResourceStripSkeleton() {
  return (
    <div className="w-full">
      <div className="mx-auto flex h-11 max-w-7xl items-center justify-between px-6">
        <div className="flex items-center gap-2.5">
          <div className="h-4 w-16 rounded bg-muted/60" />
          <div className="h-3 w-48 rounded bg-muted/40" />
        </div>
        <div className="h-3 w-56 rounded bg-muted/40" />
      </div>
    </div>
  );
}

/* ---------- Status Badge ---------- */

function StatusBadge({ status, isOnline }: { status: string; isOnline: boolean }) {
  const { t } = useTranslation();
  const isActive = status === "active";
  const isDeploying = status === "pending" && !isActive;
  return (
    <span
      className={`flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10.5px] font-medium tracking-tight ${
        isActive && isOnline
          ? "border-emerald-live/25 bg-emerald-live/8 text-emerald-live"
          : isDeploying
            ? "border-plasma/25 bg-plasma/8 text-plasma"
            : "border-muted/30 bg-muted/10 text-muted-foreground"
      }`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${
          isActive && isOnline
            ? "bg-emerald-live shadow-[0_0_6px_var(--emerald-live)]"
            : isDeploying
              ? "bg-plasma"
              : "bg-muted-foreground"
        }`}
      />
      {isActive && isOnline
        ? t("common.status.online")
        : isDeploying
          ? t("common.status.deploying")
          : t("common.status.offline")}
    </span>
  );
}

/* ---------- Resource Strip ---------- */

function PlanBadge({ plan }: { plan: string }) {
  const { t } = useTranslation();
  const isPro = plan.toLowerCase() === "pro";
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.14em] ${
        isPro
          ? "border-plasma/30 bg-foreground text-background shadow-[0_0_18px_-12px_var(--plasma)]"
          : "border-border bg-muted/30 text-muted-foreground"
      }`}
    >
      {isPro && (
        <span className="h-1.5 w-1.5 rounded-full bg-plasma shadow-[0_0_8px_var(--plasma)]" />
      )}
      {isPro ? t("dashboard.planPro") : t("dashboard.planFree")}
    </span>
  );
}

function ResourceStrip({ projectCount, plan }: { projectCount: number; plan: PlanInfo | null }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const used = projectCount;
  const limit = plan?.project_limit ?? "—";
  const isPro = plan?.code === "pro";

  return (
    <div className="w-full">
      <div className="mx-auto flex h-11 max-w-7xl items-center justify-between px-6 text-[12.5px]">
        <div className="flex items-center gap-2.5">
          <span className="rounded border border-border bg-muted/40 px-1.5 py-0.5 text-[10.5px] font-medium uppercase tracking-wider text-muted-foreground">
            {t("dashboard.planPrefix", { name: plan?.name ?? "—" })}
          </span>
          <span className="text-muted-foreground">{t("dashboard.planQuota")}</span>
          <span className="font-mono tracking-tight text-foreground">
            {used} / {limit}
          </span>
          <span className="text-muted-foreground">{t("dashboard.projectsUsed")}</span>
        </div>
        <div className="flex items-center gap-2">
          {isPro ? (
            <button
              type="button"
              onClick={() => navigate("/account/billing")}
              className="group bg-transparent transition hover:opacity-80"
              aria-label={t("dashboard.aria.manageBilling")}
            >
              <PlanBadge plan="pro" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => navigate("/account/billing")}
              className="group inline-flex h-8 items-center gap-2 rounded-lg border border-plasma/25 bg-plasma/[0.055] px-3 text-[12px] font-medium text-foreground shadow-[0_0_18px_-15px_var(--plasma)] transition-all hover:-translate-y-px hover:border-plasma/40 hover:bg-plasma/[0.085] active:translate-y-0"
            >
              <span className="text-plasma">{t("dashboard.upgradePro")}</span>
              <span className="hidden text-muted-foreground sm:inline">
                {t("dashboard.upgradeProDesc")}
              </span>
              <ArrowUpRight className="h-3 w-3 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-foreground" />
            </button>
          )}
          <CommunityEntryCompact />
        </div>
      </div>
    </div>
  );
}

/* ---------- Project Card ---------- */

function ProjectCard({
  project,
}: {
  project: ApiProject & { deployedAt: string };
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const hostname = project.url.replace(/^https?:\/\//, "").replace(/[/?#].*$/, "");
  const openProject = () => navigate(`/projects/${project.id}`);
  const copyUrl = (event: MouseEvent) => {
    event.stopPropagation();
    navigator.clipboard?.writeText(project.url).catch(() => {});
    toast.success(t("dashboard.copyUrl"), { description: project.url });
  };

  return (
    <article className="group relative flex flex-col rounded-xl border border-border bg-card tactile hover:border-foreground/25 hover:shadow-[0_0_12px_-6px_var(--glow-subtle)] transition-all duration-300">
      <button
        type="button"
        onClick={openProject}
        className="absolute inset-0 z-0 rounded-xl"
        aria-label={t("dashboard.aria.openProject", { name: project.name })}
      />
      <div className="pointer-events-none relative z-10 flex items-center justify-between px-5 pb-3 pt-5">
        <div className="flex min-w-0 items-center gap-2">
          <h3
            className="truncate text-[15px] font-semibold tracking-tight text-foreground max-w-[180px]"
            title={project.name}
          >
            {project.name}
          </h3>
          <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground/0 transition-all group-hover:translate-x-0.5 group-hover:text-muted-foreground/70" />
        </div>
        <div className="shrink-0">
          <StatusBadge status={project.status} isOnline={project.is_online} />
        </div>
      </div>

      <div className="pointer-events-none relative z-10 space-y-4 px-5 pb-5">
        <div>
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0 truncate font-mono text-[13px] tracking-tight text-foreground">
              {hostname}
            </div>
            <button
              type="button"
              onClick={copyUrl}
              className="pointer-events-auto flex h-7 w-7 shrink-0 items-center justify-center rounded-md transition-colors hover:bg-accent text-muted-foreground hover:text-foreground"
              aria-label={t("dashboard.aria.copyUrl")}
            >
              <Copy className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="mt-1 font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
            {t("dashboard.productionDomain")}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4 border-t border-border/60 pt-3">
          <div className="min-w-0">
            <div className="text-[12px] text-muted-foreground">
              {t("dashboard.todayVisitsShort")}
            </div>
            <div className="mt-1 font-mono text-[18px] font-semibold tracking-tight text-foreground">
              {project.today_html_pv.toLocaleString()}
            </div>
          </div>
          <div className="min-w-0 text-right">
            <div className="text-[12px] text-muted-foreground">{t("dashboard.lastDeploy")}</div>
            <div className="mt-1 truncate font-mono text-[13px] tracking-tight text-foreground">
              {project.deployedAt}
            </div>
          </div>
        </div>
      </div>
    </article>
  );
}

/* ---------- Project Grid ---------- */

function LoadingGrid() {
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
      <ProjectSkeleton />
      <ProjectSkeleton />
      <ProjectSkeleton />
    </div>
  );
}

function ProjectGrid({ projects }: { projects: ApiProject[] }) {
  const { t } = useTranslation();
  const items = projects
    .map((p) => ({
      ...p,
      deployedAt: p.last_deployed_at ? relativeTime(p.last_deployed_at) : t("common.never"),
    }))
    .sort((a, b) => {
      if (!a.last_deployed_at) return 1;
      if (!b.last_deployed_at) return -1;
      return b.last_deployed_at.localeCompare(a.last_deployed_at);
    });

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
      {items.map((p) => (
        <ProjectCard key={p.id} project={p} />
      ))}
    </div>
  );
}

/* ---------- Dashboard Title ---------- */

function DashboardTitle({
  projects,
  onNewProject,
}: {
  projects: ApiProject[];
  onNewProject: () => void;
}) {
  const { t } = useTranslation();
  const totalToday = projects.reduce((sum, project) => sum + project.today_html_pv, 0);
  const lastDeployedAt = projects
    .map((project) => project.last_deployed_at)
    .filter((value): value is string => Boolean(value))
    .sort()
    .at(-1);
  const projectLabel = t("dashboard.projectCount", { count: projects.length });
  const todayLabel = t("dashboard.todayVisits", { count: totalToday.toLocaleString() });
  const deployLabel = lastDeployedAt
    ? t("dashboard.recentDeploy", { time: relativeTime(lastDeployedAt) })
    : t("dashboard.noDeploy");

  return (
    <div className="pt-8">
      <div className="flex items-end justify-between">
        <div>
          <Breadcrumbs
            items={[
              { label: t("dashboard.breadcrumb.console") },
              { label: t("dashboard.breadcrumb.projectList") },
            ]}
          />
          <h1 className="mt-2 text-[28px] font-semibold tracking-tight text-foreground">
            {t("dashboard.allProjects")}
          </h1>
          <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[12px] tracking-tight text-muted-foreground">
            <span>{projectLabel}</span>
            <span className="text-border">·</span>
            <span>{todayLabel}</span>
            <span className="text-border">·</span>
            <span>{deployLabel}</span>
          </div>
        </div>
        <button
          type="button"
          onClick={onNewProject}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-foreground px-3.5 text-[13px] font-medium tracking-tight text-background shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_10px_30px_-10px_rgba(0,0,0,0.45)] transition-all duration-[220ms] ease-[cubic-bezier(0.16,1,0.3,1)] hover:-translate-y-[1px] hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_14px_40px_-8px_rgba(0,0,0,0.55)] active:translate-y-0 active:scale-[.985]"
        >
          <Plus className="h-3.5 w-3.5" strokeWidth={2.5} />
          {t("dashboard.newDeploy")}
        </button>
      </div>
    </div>
  );
}

/* ---------- Empty State ---------- */

function EmptyState({ loading, onNewProject }: { loading: boolean; onNewProject: () => void }) {
  const { t } = useTranslation();
  if (loading) return null;
  return (
    <div className="relative flex flex-col items-center justify-center rounded-2xl border border-border bg-card tactile-elevated px-10 py-20 text-center">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 rounded-2xl bg-[radial-gradient(circle_at_center,rgba(255,255,255,0.03)_0%,transparent_70%)]"
      />
      <div className="mb-7 flex h-14 w-14 items-center justify-center rounded-2xl border border-border bg-surface shadow-[0_8px_30px_rgba(255,255,255,0.04)]">
        <Upload className="h-5 w-5 text-plasma" />
      </div>
      <h2 className="text-[20px] font-semibold tracking-tight text-foreground">
        {t("dashboard.empty.title")}
      </h2>
      <p className="mt-[14px] max-w-md text-[13.5px] leading-relaxed text-muted-foreground">
        {t("dashboard.empty.desc")}
      </p>
      <button
        type="button"
        onClick={onNewProject}
        className="mt-8 inline-flex h-10 items-center gap-2 rounded-lg bg-foreground px-4 text-[13px] font-medium tracking-tight text-background shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_10px_30px_-10px_rgba(0,0,0,0.45)] transition-all duration-[220ms] ease-[cubic-bezier(0.16,1,0.3,1)] hover:-translate-y-[1px] hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_14px_40px_-8px_rgba(0,0,0,0.55)] active:translate-y-0 active:scale-[.985]"
      >
        <Upload className="h-3.5 w-3.5" strokeWidth={2.5} />
        {t("dashboard.newDeploy")}
      </button>
    </div>
  );
}

/* ---------- Page ---------- */

export function DashboardPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [projects, setProjects] = useState<ApiProject[] | null>(null);
  const [plan, setPlan] = useState<PlanInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [showDeploy, setShowDeploy] = useState(false);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const [projectsData, plansData] = await Promise.all([
        apiGet<{ items: ApiProject[] }>("/api/projects"),
        apiGet<{ items: PlanInfo[] }>("/api/plans"),
      ]);
      setProjects(projectsData.items);
      if (user) {
        const match = plansData.items.find((p) => p.code === user.plan);
        setPlan(match ?? plansData.items[0]);
      }
    } catch {
      toast.error(t("dashboard.toast.loadFailed"));
    } finally {
      setLoading(false);
    }
  }, [user, t]);

  useEffect(() => {
    if (user) fetchData();
  }, [user, fetchData]);

  const projectList = projects ?? [];
  const isEmpty = !loading && projectList.length === 0;

  return (
    <div className="min-h-screen bg-background text-foreground relative">
      <div className="fixed inset-0 bg-microdots pointer-events-none" />
      <div className="fixed inset-0 cockpit-vignette pointer-events-none" />

      <div className="relative min-h-screen flex flex-col">
        <Nav />

        {loading ? (
          <ResourceStripSkeleton />
        ) : (
          <ResourceStrip projectCount={projectList.length} plan={plan} />
        )}

        <main className="mx-auto max-w-7xl w-full px-6 flex-1 pb-16">
          <DashboardTitle projects={projectList} onNewProject={() => setShowDeploy(true)} />

          <div className="mt-8">
            {isEmpty ? (
              <EmptyState loading={loading} onNewProject={() => setShowDeploy(true)} />
            ) : loading ? (
              <LoadingGrid />
            ) : (
              <ProjectGrid projects={projectList} />
            )}
          </div>
        </main>

        <SiteFooter />
      </div>

      <DeployDialog open={showDeploy} onClose={() => setShowDeploy(false)} onDeployed={fetchData} />
    </div>
  );
}
