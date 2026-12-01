import { FunnelChart, PlanPieChart, TrafficChart, TrendChart } from "@/components/charts";
import { Header } from "@/components/layout/header";
import { Main } from "@/components/layout/main";
import { ProfileDropdown } from "@/components/profile-dropdown";
import { ThemeSwitch } from "@/components/theme-switch";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import i18n from "@/i18n";
import { type ConsoleStats, fetchConsoleStats } from "@/lib/admin-api";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowUpRight, BarChart3, CreditCard, Eye, TrendingUp, Users } from "lucide-react";
import { useTranslation } from "react-i18next";

export function Dashboard() {
  const { t } = useTranslation();
  const { data: stats, isLoading } = useQuery({
    queryKey: ["admin-console-stats"],
    queryFn: fetchConsoleStats,
  });

  return (
    <>
      <Header fixed>
        <div className="ml-auto flex items-center gap-2">
          <ThemeSwitch />
          <ProfileDropdown />
        </div>
      </Header>
      <Main>
        <div className="mb-6">
          <h1 className="text-2xl font-bold tracking-tight">{t("dashboard.title")}</h1>
          <p className="text-sm text-muted-foreground">{t("dashboard.overviewDesc")}</p>
        </div>

        <Tabs defaultValue="growth" className="space-y-4">
          <TabsList>
            <TabsTrigger value="growth" className="gap-2">
              <TrendingUp className="h-4 w-4" />
              {t("dashboard.growth")}
            </TabsTrigger>
            <TabsTrigger value="traffic" className="gap-2">
              <BarChart3 className="h-4 w-4" />
              {t("dashboard.traffic")}
            </TabsTrigger>
          </TabsList>

          <TabsContent value="growth">
            <GrowthAnalysisTab stats={stats} isLoading={isLoading} />
          </TabsContent>

          <TabsContent value="traffic">
            <TrafficAnalysisTab stats={stats} isLoading={isLoading} />
          </TabsContent>
        </Tabs>
      </Main>
    </>
  );
}

function GrowthAnalysisTab({
  stats,
  isLoading,
}: {
  stats: ConsoleStats | undefined;
  isLoading: boolean;
}) {
  const { t } = useTranslation();
  const coreMetrics = [
    {
      title: t("dashboard.totalUsers"),
      value: stats?.totalUsers ?? "-",
      icon: Users,
      description: t("dashboard.cumulativeUsers"),
    },
    {
      title: t("dashboard.todayNewUsers"),
      value: stats?.todayNewUsers ?? "-",
      icon: ArrowUpRight,
      description: t("dashboard.todayNewDesc"),
    },
    {
      title: t("dashboard.proUsers"),
      value: stats?.totalProUsers ?? "-",
      icon: CreditCard,
      description: t("dashboard.proUsersDesc"),
    },
    {
      title: t("dashboard.todayConverted"),
      value: stats?.todayConvertedUsers ?? "-",
      icon: TrendingUp,
      description: t("dashboard.todayConvertedDesc"),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {coreMetrics.map((metric) => (
          <Card key={metric.title}>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">{metric.title}</CardTitle>
              <metric.icon className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              {isLoading ? (
                <Skeleton className="h-8 w-20" />
              ) : (
                <>
                  <div className="text-2xl font-bold">{metric.value}</div>
                  <p className="text-xs text-muted-foreground">{metric.description}</p>
                </>
              )}
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <PlanPieChart
          title={t("dashboard.planDistribution")}
          data={[
            {
              name: t("dashboard.freeUsers"),
              value: stats?.planDistribution.free ?? 0,
              color: "#94a3b8",
            },
            {
              name: t("dashboard.proUsersChart"),
              value: stats?.planDistribution.pro ?? 0,
              color: "#8b5cf6",
            },
          ]}
          isLoading={isLoading}
        />

        <FunnelChart
          title={t("dashboard.conversionFunnel")}
          data={[
            {
              name: t("dashboard.registeredUsers"),
              value: stats?.conversionFunnel.registered ?? 0,
              color: "#3b82f6",
            },
            {
              name: t("dashboard.hasDeployment"),
              value: stats?.conversionFunnel.hasDeployment ?? 0,
              color: "#8b5cf6",
            },
            {
              name: t("dashboard.paidUsers"),
              value: stats?.conversionFunnel.paidUsers ?? 0,
              color: "#22c55e",
            },
          ]}
          isLoading={isLoading}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <TrendChart
          title={t("dashboard.userGrowth")}
          data={
            stats?.userGrowthTrend?.map((item) => ({
              date: item.date,
              value: item.count,
            })) ?? []
          }
          isLoading={isLoading}
          color="#3b82f6"
          valueLabel={t("dashboard.newUsers")}
        />

        <TrendChart
          title={t("dashboard.proGrowth")}
          data={
            stats?.proUserGrowthTrend?.map((item) => ({
              date: item.date,
              value: item.count,
            })) ?? []
          }
          isLoading={isLoading}
          color="#8b5cf6"
          valueLabel={t("dashboard.newPro")}
        />
      </div>
    </div>
  );
}

const deploymentStatusBadge = (status: string) => {
  const map: Record<
    string,
    { label: string; variant: "default" | "secondary" | "destructive" | "outline" }
  > = {
    queued: { label: i18n.t("deployments.status.queued"), variant: "secondary" },
    uploading: { label: i18n.t("deployments.status.uploading"), variant: "secondary" },
    validating: { label: i18n.t("deployments.status.validating"), variant: "secondary" },
    deploying: { label: i18n.t("deployments.status.deploying"), variant: "secondary" },
    success: { label: i18n.t("deployments.status.success"), variant: "default" },
    failed: { label: i18n.t("deployments.status.failed"), variant: "destructive" },
    pruned: { label: i18n.t("deployments.status.pruned"), variant: "outline" },
  };
  const item = map[status] || { label: status, variant: "outline" as const };
  return (
    <Badge variant={item.variant} className="shrink-0 text-xs">
      {item.label}
    </Badge>
  );
};

const formatDateTime = (value: string) =>
  new Date(value).toLocaleString(i18n.language, {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });

function TrafficAnalysisTab({
  stats,
  isLoading,
}: {
  stats: ConsoleStats | undefined;
  isLoading: boolean;
}) {
  const { t } = useTranslation();
  const siteMetrics = [
    {
      title: t("dashboard.sitePv"),
      value: stats?.todaySitePv ?? "-",
      icon: Eye,
      description: t("dashboard.sitePvDesc"),
    },
    {
      title: t("dashboard.siteUv"),
      value: stats?.todaySiteUv ?? "-",
      icon: Users,
      description: t("dashboard.siteUvDesc"),
    },
    {
      title: t("dashboard.hostPv"),
      value: stats?.todayHostPv ?? "-",
      icon: Eye,
      description: t("dashboard.hostPvDesc"),
    },
    {
      title: t("dashboard.hostUv"),
      value: stats?.todayHostUv ?? "-",
      icon: Users,
      description: t("dashboard.hostUvDesc"),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {siteMetrics.map((metric) => (
          <Card key={metric.title}>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">{metric.title}</CardTitle>
              <metric.icon className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              {isLoading ? (
                <Skeleton className="h-8 w-20" />
              ) : (
                <>
                  <div className="text-2xl font-bold">{metric.value}</div>
                  <p className="text-xs text-muted-foreground">{metric.description}</p>
                </>
              )}
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <TrafficChart
          title={t("dashboard.siteTraffic")}
          data={stats?.siteTrafficTrend ?? []}
          isLoading={isLoading}
        />

        <TrafficChart
          title={t("dashboard.hostTraffic")}
          data={stats?.hostTrafficTrend ?? []}
          isLoading={isLoading}
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-medium">{t("dashboard.recentDeploys")}</CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <Skeleton className="h-40" />
          ) : stats?.recentDeployments && stats.recentDeployments.length > 0 ? (
            <div className="divide-y rounded-md border">
              {stats.recentDeployments.slice(0, 5).map((deployment) => (
                <div
                  key={deployment.id}
                  className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 px-3 py-2 text-sm"
                >
                  <div className="min-w-0">
                    <div className="flex min-w-0 items-center gap-2">
                      {deploymentStatusBadge(deployment.status)}
                      <Link
                        to="/deployments"
                        search={{ project_id: deployment.projectId }}
                        title={deployment.projectName ?? deployment.projectId}
                        className="min-w-0 truncate font-medium text-blue-600 hover:underline dark:text-blue-400"
                      >
                        {deployment.projectName ?? deployment.projectId}
                      </Link>
                    </div>
                    <div className="mt-1 truncate font-mono text-xs text-muted-foreground">
                      {deployment.id}
                    </div>
                  </div>
                  <span className="self-center whitespace-nowrap text-xs text-muted-foreground">
                    {formatDateTime(deployment.createdAt)}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">{t("dashboard.noDeploys")}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
