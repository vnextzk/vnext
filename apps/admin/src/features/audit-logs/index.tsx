import { Header } from "@/components/layout/header";
import { Main } from "@/components/layout/main";
import { ProfileDropdown } from "@/components/profile-dropdown";
import { ThemeSwitch } from "@/components/theme-switch";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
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
import { type AdminAuditLog, fetchAuditLogs } from "@/lib/admin-api";
import { useQuery } from "@tanstack/react-query";
import { type ColumnDef, flexRender, getCoreRowModel, useReactTable } from "@tanstack/react-table";
import { useState } from "react";
import { useTranslation } from "react-i18next";

function formatAuditPayload(payload: unknown): string {
  if (payload === null || payload === undefined || payload === "") return "";
  if (typeof payload === "string") {
    try {
      return JSON.stringify(JSON.parse(payload), null, 2);
    } catch {
      return payload;
    }
  }
  return JSON.stringify(payload, null, 2) ?? String(payload);
}

export function AuditLogsPage() {
  const { t } = useTranslation();
  const [page, setPage] = useState(1);
  const [actionFilter, setActionFilter] = useState("");
  const [detail, setDetail] = useState<AdminAuditLog | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["admin-audit-logs", page, actionFilter],
    queryFn: () => fetchAuditLogs({ page, page_size: 20, action: actionFilter || undefined }),
  });

  const columns: ColumnDef<AdminAuditLog>[] = [
    {
      accessorKey: "createdAt",
      header: t("auditLogs.createdAt"),
      cell: ({ row }) => new Date(row.original.createdAt).toLocaleString(i18n.language),
    },
    {
      accessorKey: "adminUserId",
      header: t("auditLogs.adminId"),
      cell: ({ row }) => <span className="font-mono text-xs">{row.original.adminUserId}</span>,
    },
    {
      accessorKey: "action",
      header: t("common.actions"),
      cell: ({ row }) => <Badge variant="outline">{row.original.action}</Badge>,
    },
    {
      accessorKey: "targetType",
      header: t("auditLogs.targetType"),
      cell: ({ row }) => row.original.targetType || "-",
    },
    {
      accessorKey: "targetId",
      header: t("auditLogs.targetId"),
      cell: ({ row }) => <span className="font-mono text-xs">{row.original.targetId || "-"}</span>,
    },
    {
      id: "actions",
      header: t("common.actions"),
      cell: ({ row }) => (
        <Button variant="outline" size="sm" onClick={() => setDetail(row.original)}>
          {t("common.view")}
        </Button>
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
          <h1 className="text-2xl font-bold tracking-tight">{t("auditLogs.title")}</h1>
        </div>
        <div className="mb-4">
          <input
            className="flex h-9 w-64 rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm"
            placeholder={t("auditLogs.searchPlaceholder")}
            value={actionFilter}
            onChange={(e) => {
              setActionFilter(e.target.value);
              setPage(1);
            }}
          />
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

      <Dialog open={!!detail} onOpenChange={(o) => !o && setDetail(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("auditLogs.detail")}</DialogTitle>
          </DialogHeader>
          {detail && <AuditLogDetailContent detail={detail} />}
        </DialogContent>
      </Dialog>
    </>
  );
}

function AuditLogDetailContent({ detail }: { detail: AdminAuditLog }) {
  const { t } = useTranslation();
  const payload = formatAuditPayload(detail.payloadJson);

  return (
    <div className="space-y-3 text-sm">
      <div>
        <strong>ID：</strong>
        <span className="font-mono">{detail.id}</span>
      </div>
      <div>
        <strong>{t("auditLogs.createdAt")}：</strong>
        {new Date(detail.createdAt).toLocaleString(i18n.language)}
      </div>
      <div>
        <strong>{t("auditLogs.admin")}：</strong>
        {detail.adminUserId}
      </div>
      <div>
        <strong>{t("auditLogs.action")}：</strong>
        {detail.action}
      </div>
      <div>
        <strong>{t("auditLogs.targetType")}：</strong>
        {detail.targetType || "-"}
      </div>
      <div>
        <strong>{t("auditLogs.targetId")}：</strong>
        {detail.targetId || "-"}
      </div>
      {detail.ip && (
        <div>
          <strong>{t("auditLogs.ip")}：</strong>
          <span className="font-mono">{detail.ip}</span>
        </div>
      )}
      {payload && (
        <div>
          <strong>{t("auditLogs.payload")}：</strong>
          <pre className="mt-1 overflow-auto rounded bg-muted p-2 text-xs">{payload}</pre>
        </div>
      )}
    </div>
  );
}
