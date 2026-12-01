import { Header } from "@/components/layout/header";
import { Main } from "@/components/layout/main";
import { ProfileDropdown } from "@/components/profile-dropdown";
import { ThemeSwitch } from "@/components/theme-switch";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
import { type AdminDeployment, fetchDeployments } from "@/lib/admin-api";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { type ColumnDef, flexRender, getCoreRowModel, useReactTable } from "@tanstack/react-table";
import { useState } from "react";
import { useTranslation } from "react-i18next";

const statusBadge = (status: string) => {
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
  const s = map[status] || { label: status, variant: "outline" as const };
  return <Badge variant={s.variant}>{s.label}</Badge>;
};

const formatDuration = (ms: number | null) => {
  if (ms == null) return "-";
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
};

const formatBytes = (bytes: number | null) => {
  if (bytes == null) return "-";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
};

export function DeploymentsPage() {
  const { t } = useTranslation();
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState("all");
  const [projectId, setProjectId] = useState("");

  const { data, isLoading } = useQuery({
    queryKey: ["admin-deployments", page, statusFilter, projectId],
    queryFn: () =>
      fetchDeployments({
        page,
        page_size: 20,
        status: statusFilter !== "all" ? statusFilter : undefined,
        project_id: projectId || undefined,
      }),
  });

  const columns: ColumnDef<AdminDeployment>[] = [
    {
      accessorKey: "id",
      header: "Deploy ID",
      cell: ({ row }) => <span className="font-mono text-xs">{row.original.id}</span>,
    },
    {
      accessorKey: "projectName",
      header: () => <span className="block w-36">{t("deployments.projectName")}</span>,
      cell: ({ row }) => (
        <div className="w-36 min-w-0">
          <Link
            to="/projects"
            search={{ q: row.original.projectId }}
            title={row.original.projectName}
            className="block truncate text-blue-600 hover:underline dark:text-blue-400"
          >
            {row.original.projectName}
          </Link>
        </div>
      ),
    },
    { accessorKey: "username", header: t("deployments.username") },
    {
      accessorKey: "status",
      header: t("common.status"),
      cell: ({ row }) => statusBadge(row.original.status),
    },
    { accessorKey: "source", header: t("deployments.source") },
    {
      accessorKey: "fileCount",
      header: t("deployments.fileCount"),
      cell: ({ row }) => row.original.fileCount ?? "-",
    },
    {
      accessorKey: "sourceBytes",
      header: t("deployments.sourceBytes"),
      cell: ({ row }) => formatBytes(row.original.sourceBytes),
    },
    {
      accessorKey: "unpackedSize",
      header: t("deployments.unpackedSize"),
      cell: ({ row }) => formatBytes(row.original.unpackedSize),
    },
    {
      accessorKey: "errorCode",
      header: t("deployments.errorCode"),
      cell: ({ row }) =>
        row.original.errorCode ? (
          <Badge variant="destructive">{row.original.errorCode}</Badge>
        ) : (
          "-"
        ),
    },
    {
      accessorKey: "totalMs",
      header: t("deployments.totalMs"),
      cell: ({ row }) => formatDuration(row.original.totalMs),
    },
    {
      accessorKey: "validateMs",
      header: t("deployments.validateMs"),
      cell: ({ row }) => formatDuration(row.original.validateMs),
    },
    {
      accessorKey: "uploadMs",
      header: t("deployments.uploadMs"),
      cell: ({ row }) => formatDuration(row.original.uploadMs),
    },
    {
      accessorKey: "routeCheckMs",
      header: t("deployments.routeCheckMs"),
      cell: ({ row }) => formatDuration(row.original.routeCheckMs),
    },
    {
      accessorKey: "createdAt",
      header: t("common.createdAt"),
      cell: ({ row }) => new Date(row.original.createdAt).toLocaleString(i18n.language),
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
          <h1 className="text-2xl font-bold tracking-tight">{t("deployments.title")}</h1>
        </div>
        <div className="mb-4 flex flex-wrap gap-4">
          <input
            className="flex h-9 w-64 rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm"
            placeholder={t("deployments.searchProjectId")}
            value={projectId}
            onChange={(e) => {
              setProjectId(e.target.value);
              setPage(1);
            }}
          />
          <Select
            value={statusFilter}
            onValueChange={(v) => {
              setStatusFilter(v);
              setPage(1);
            }}
          >
            <SelectTrigger className="w-32">
              <SelectValue placeholder={t("deployments.allStatus")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("table.filter.all")}</SelectItem>
              <SelectItem value="queued">{t("deployments.status.queued")}</SelectItem>
              <SelectItem value="uploading">{t("deployments.status.uploading")}</SelectItem>
              <SelectItem value="validating">{t("deployments.status.validating")}</SelectItem>
              <SelectItem value="deploying">{t("deployments.status.deploying")}</SelectItem>
              <SelectItem value="success">{t("deployments.status.success")}</SelectItem>
              <SelectItem value="failed">{t("deployments.status.failed")}</SelectItem>
              <SelectItem value="pruned">{t("deployments.status.pruned")}</SelectItem>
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
    </>
  );
}
