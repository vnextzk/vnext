import { Header } from "@/components/layout/header";
import { Main } from "@/components/layout/main";
import { ProfileDropdown } from "@/components/profile-dropdown";
import { ThemeSwitch } from "@/components/theme-switch";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import i18n from "@/i18n";
import {
  type AdminProject,
  type AdminProjectSortBy,
  type AdminProjectSortOrder,
  deleteProject,
  fetchProjects,
} from "@/lib/admin-api";
import { withBypassToken } from "@/lib/auth-api";
import { Route } from "@/routes/_authenticated/projects";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { type ColumnDef, flexRender, getCoreRowModel, useReactTable } from "@tanstack/react-table";
import { ArrowDown, ArrowUp, Check, Copy } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

const statusBadge = (status: string) => {
  const map: Record<
    string,
    { label: string; variant: "default" | "secondary" | "destructive" | "outline" }
  > = {
    active: { label: i18n.t("projects.status.deployed"), variant: "default" },
    pending: { label: i18n.t("projects.status.toDeploy"), variant: "secondary" },
    failed: { label: i18n.t("projects.status.failed"), variant: "destructive" },
    deleted: { label: i18n.t("projects.status.deleted"), variant: "destructive" },
  };
  const s = map[status] || { label: status, variant: "outline" as const };
  return <Badge variant={s.variant}>{s.label}</Badge>;
};

const projectDisplayStatus = (project: AdminProject) => {
  if (
    project.status === "active" &&
    ["deploy_failed", "sync_failed"].includes(project.routeStatus)
  ) {
    return "failed";
  }
  return project.status;
};

const onlineBadge = (isOnline: boolean) => (
  <Badge variant={isOnline ? "default" : "secondary"}>
    {isOnline ? i18n.t("projects.online") : i18n.t("projects.offline")}
  </Badge>
);

function formatDateTime(value: string | null | undefined) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  const pad = (part: number) => part.toString().padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}

function SortHeader({
  label,
  field,
  sortBy,
  sortOrder,
  onSort,
}: {
  label: string;
  field: AdminProjectSortBy;
  sortBy: AdminProjectSortBy;
  sortOrder: AdminProjectSortOrder;
  onSort: (field: AdminProjectSortBy) => void;
}) {
  const active = sortBy === field;
  const Icon = active && sortOrder === "asc" ? ArrowUp : ArrowDown;
  return (
    <button
      className="inline-flex items-center gap-1.5 font-medium hover:text-foreground"
      type="button"
      onClick={() => onSort(field)}
    >
      {label}
      <Icon className={`h-3.5 w-3.5 ${active ? "opacity-100" : "opacity-35"}`} />
    </button>
  );
}

function CopyProjectName({ name }: { name: string }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);

  const copyName = async () => {
    await navigator.clipboard.writeText(name);
    setCopied(true);
    toast.success(t("projects.toast.appNameCopied"));
    window.setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="flex max-w-[220px] items-center gap-1.5">
      <span className="min-w-0 truncate" title={name}>
        {name}
      </span>
      <button
        type="button"
        onClick={copyName}
        className="shrink-0 text-muted-foreground transition-colors hover:text-foreground"
        title={t("projects.copyAppName")}
      >
        {copied ? (
          <Check className="h-3.5 w-3.5 text-green-500" />
        ) : (
          <Copy className="h-3.5 w-3.5" />
        )}
      </button>
    </div>
  );
}

export function ProjectsPage() {
  const { t } = useTranslation();
  const routeSearch = Route.useSearch();
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState(routeSearch.q ?? "");
  const [statusFilter, setStatusFilter] = useState("active");
  const [usernameFilter, setUsernameFilter] = useState("");
  const [sortBy, setSortBy] = useState<AdminProjectSortBy>("created_at");
  const [sortOrder, setSortOrder] = useState<AdminProjectSortOrder>("desc");
  const [deleteTarget, setDeleteTarget] = useState<AdminProject | null>(null);
  const [deleteNotify, setDeleteNotify] = useState(true);

  const { data, isLoading } = useQuery({
    queryKey: ["admin-projects", page, search, statusFilter, usernameFilter, sortBy, sortOrder],
    queryFn: () =>
      fetchProjects({
        page,
        page_size: 20,
        q: search || undefined,
        status: statusFilter,
        username: usernameFilter || undefined,
        sort_by: sortBy,
        sort_order: sortOrder,
      }),
  });

  const deleteMutation = useMutation({
    mutationFn: ({
      projectId,
      notify,
    }: {
      projectId: string;
      notify: boolean;
    }) =>
      deleteProject(projectId, {
        notify_user: notify,
      }),
    onSuccess: () => {
      toast.success(t("projects.toast.deleted"));
      queryClient.invalidateQueries({ queryKey: ["admin-projects"] });
      setDeleteTarget(null);
    },
    onError: () => toast.error(t("toast.deleteFailed")),
  });

  const toggleSort = (field: AdminProjectSortBy) => {
    setPage(1);
    if (sortBy === field) {
      setSortOrder((value) => (value === "desc" ? "asc" : "desc"));
      return;
    }
    setSortBy(field);
    setSortOrder("desc");
  };

  const columns: ColumnDef<AdminProject>[] = [
    {
      accessorKey: "id",
      header: t("projects.id"),
      cell: ({ row }) => <span className="font-mono text-xs">{row.original.id}</span>,
    },
    {
      accessorKey: "name",
      header: t("projects.appName"),
      cell: ({ row }) => <CopyProjectName name={row.original.name} />,
    },
    {
      accessorKey: "username",
      header: t("projects.username"),
      cell: ({ row }) =>
        row.original.username ? (
          <Link
            to="/users"
            search={{ q: row.original.username }}
            className="text-blue-600 hover:underline dark:text-blue-400"
          >
            {row.original.username}
          </Link>
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
    },
    {
      accessorKey: "status",
      header: t("common.status"),
      cell: ({ row }) => statusBadge(projectDisplayStatus(row.original)),
    },
    {
      accessorKey: "isOnline",
      header: t("projects.onlineStatus"),
      cell: ({ row }) => onlineBadge(row.original.isOnline),
    },
    {
      accessorKey: "randomSubdomain",
      header: t("projects.randomSubdomain"),
      cell: ({ row }) => (
        <a
          href={withBypassToken(`https://${row.original.randomSubdomain}.vnxt.cc`)}
          target="_blank"
          rel="noopener noreferrer"
          className="font-mono text-xs text-blue-600 hover:underline dark:text-blue-400"
        >
          {row.original.randomSubdomain}
        </a>
      ),
    },
    {
      accessorKey: "customSubdomain",
      header: t("projects.customSubdomain"),
      cell: ({ row }) =>
        row.original.customSubdomain ? (
          <a
            href={withBypassToken(`https://${row.original.customSubdomain}.vnxt.cc`)}
            target="_blank"
            rel="noopener noreferrer"
            className="font-mono text-xs text-blue-600 hover:underline dark:text-blue-400"
          >
            {row.original.customSubdomain}
          </a>
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
    },
    {
      accessorKey: "customDomains",
      header: t("projects.customDomain"),
      cell: ({ row }) => {
        const domains = row.original.customDomains || [];
        if (domains.length === 0) return <span className="text-muted-foreground">—</span>;
        return (
          <div className="flex flex-col gap-1">
            {domains.map((d) => (
              <a
                key={d.domain}
                href={withBypassToken(`https://${d.domain}`)}
                target="_blank"
                rel="noopener noreferrer"
                className="font-mono text-xs text-blue-600 hover:underline dark:text-blue-400"
              >
                {d.domain}
                {d.status !== "active" && (
                  <Badge variant="outline" className="ml-1 text-[10px]">
                    {d.status}
                  </Badge>
                )}
              </a>
            ))}
          </div>
        );
      },
    },
    {
      accessorKey: "createdAt",
      header: () => (
        <SortHeader
          field="created_at"
          label={t("projects.createdAt")}
          sortBy={sortBy}
          sortOrder={sortOrder}
          onSort={toggleSort}
        />
      ),
      cell: ({ row }) => formatDateTime(row.original.createdAt),
    },
    {
      accessorKey: "lastDeploymentAt",
      header: () => (
        <SortHeader
          field="last_deployment_at"
          label={t("projects.lastDeploymentAt")}
          sortBy={sortBy}
          sortOrder={sortOrder}
          onSort={toggleSort}
        />
      ),
      cell: ({ row }) => formatDateTime(row.original.lastDeploymentAt),
    },
    {
      id: "actions",
      header: t("common.actions"),
      cell: ({ row }) => (
        <div className="flex gap-2">
          {row.original.status !== "deleted" && (
            <Button variant="destructive" size="sm" onClick={() => setDeleteTarget(row.original)}>
              {t("common.delete")}
            </Button>
          )}
        </div>
      ),
    },
  ];

  const table = useReactTable({
    data: data?.items || [],
    columns,
    getCoreRowModel: getCoreRowModel(),
    manualPagination: true,
    pageCount: Math.ceil((data?.total || 0) / 20),
    state: { pagination: { pageIndex: page - 1, pageSize: 20 } },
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
        <div className="mb-4">
          <h1 className="text-2xl font-bold">{t("projects.title")}</h1>
        </div>
        <div className="mb-4 flex gap-2">
          <Input
            placeholder={t("projects.searchPlaceholder")}
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            className="w-72"
          />
          <Input
            placeholder={t("projects.usernamePlaceholder")}
            value={usernameFilter}
            onChange={(e) => {
              setUsernameFilter(e.target.value);
              setPage(1);
            }}
            className="w-48"
          />
          <Select
            value={statusFilter}
            onValueChange={(v) => {
              setStatusFilter(v);
              setPage(1);
            }}
          >
            <SelectTrigger className="w-32">
              <SelectValue placeholder={t("projects.statusPlaceholder")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="active">{t("projects.status.deployed")}</SelectItem>
              <SelectItem value="failed">{t("projects.status.failed")}</SelectItem>
              <SelectItem value="deleted">{t("projects.status.deleted")}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="rounded-md border">
          <Table>
            <TableHeader>
              {table.getHeaderGroups().map((hg) => (
                <TableRow key={hg.id}>
                  {hg.headers.map((h) => (
                    <TableHead key={h.id}>
                      {flexRender(h.column.columnDef.header, h.getContext())}
                    </TableHead>
                  ))}
                </TableRow>
              ))}
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={columns.length} className="h-32">
                    <Skeleton className="h-4 w-full" />
                  </TableCell>
                </TableRow>
              ) : table.getRowModel().rows.length ? (
                table.getRowModel().rows.map((row) => (
                  <TableRow key={row.id}>
                    {row.getVisibleCells().map((cell) => (
                      <TableCell key={cell.id}>
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell
                    colSpan={columns.length}
                    className="h-32 text-center text-muted-foreground"
                  >
                    {t("table.noResults")}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
        <div className="mt-4 flex items-center justify-between">
          <span className="text-sm text-muted-foreground">
            {t("table.total", { count: data?.total || 0 })}
          </span>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={page <= 1}
              onClick={() => setPage(page - 1)}
            >
              {t("table.previous")}
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={!data || page * 20 >= (data?.total || 0)}
              onClick={() => setPage(page + 1)}
            >
              {t("table.next")}
            </Button>
          </div>
        </div>
      </Main>

      <Dialog open={!!deleteTarget} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("projects.deleteProject")}</DialogTitle>
            <DialogDescription>
              {t("projects.confirmDeleteDesc", { name: deleteTarget?.name })}
              <ul className="mt-2 list-disc pl-5">
                <li>{t("projects.deleteItem.deployments")}</li>
                <li>{t("projects.deleteItem.domains")}</li>
                <li>{t("projects.deleteItem.analytics")}</li>
              </ul>
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={deleteNotify}
                onChange={(e) => setDeleteNotify(e.target.checked)}
              />
              {t("projects.notifyUser")}
            </label>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteTarget(null)}>
              {t("common.cancel")}
            </Button>
            <Button
              variant="destructive"
              onClick={() =>
                deleteTarget &&
                deleteMutation.mutate({
                  projectId: deleteTarget.id,
                  notify: deleteNotify,
                })
              }
              loading={deleteMutation.isPending}
            >
              {t("projects.confirmDeleteAction")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
