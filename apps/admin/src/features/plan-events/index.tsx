import { Header } from "@/components/layout/header";
import { Main } from "@/components/layout/main";
import { ProfileDropdown } from "@/components/profile-dropdown";
import { ThemeSwitch } from "@/components/theme-switch";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
import { type AdminPlanEntitlementEvent, fetchPlanEntitlementEvents } from "@/lib/admin-api";
import { useQuery } from "@tanstack/react-query";
import { type ColumnDef, flexRender, getCoreRowModel, useReactTable } from "@tanstack/react-table";
import { useState } from "react";
import { useTranslation } from "react-i18next";

const eventTypeLabel: Record<string, string> = {
  redeem_upgrade: i18n.t("planEvents.event.redeemUpgrade"),
  redeem_renew: i18n.t("planEvents.event.redeemRenew"),
  purchase_upgrade: i18n.t("planEvents.event.purchaseUpgrade"),
  purchase_new: i18n.t("planEvents.event.purchaseNew"),
  admin_change: i18n.t("planEvents.event.adminChange"),
  expire_downgrade: i18n.t("planEvents.event.expireDowngrade"),
};

export function PlanEventsPage() {
  const { t } = useTranslation();
  const [page, setPage] = useState(1);

  const { data, isLoading } = useQuery({
    queryKey: ["admin-plan-events", page],
    queryFn: () => fetchPlanEntitlementEvents({ page, page_size: 20 }),
  });

  const columns: ColumnDef<AdminPlanEntitlementEvent>[] = [
    {
      accessorKey: "id",
      header: t("planEvents.id"),
      cell: ({ row }) => <span className="font-mono text-xs">{row.original.id.slice(0, 12)}…</span>,
    },
    {
      accessorKey: "username",
      header: t("planEvents.user"),
      cell: ({ row }) => row.original.username ?? row.original.userId.slice(0, 8),
    },
    {
      accessorKey: "eventType",
      header: t("planEvents.eventType"),
      cell: ({ row }) => eventTypeLabel[row.original.eventType] ?? row.original.eventType,
    },
    {
      accessorKey: "sourceType",
      header: t("planEvents.source"),
      cell: ({ row }) => (
        <Badge variant="outline">
          {row.original.sourceType === "redeem_code"
            ? t("planEvents.source.redeemCode")
            : row.original.sourceType === "order"
              ? t("planEvents.source.order")
              : row.original.sourceType}
        </Badge>
      ),
    },
    {
      accessorKey: "fromPlan",
      header: t("planEvents.fromPlan"),
      cell: ({ row }) => <Badge variant="secondary">{row.original.fromPlan.toUpperCase()}</Badge>,
    },
    {
      accessorKey: "toPlan",
      header: t("planEvents.toPlan"),
      cell: ({ row }) => (
        <Badge variant={row.original.toPlan === "pro" ? "default" : "secondary"}>
          {row.original.toPlan.toUpperCase()}
        </Badge>
      ),
    },
    {
      accessorKey: "toPlanExpiresAt",
      header: t("planEvents.toPlanExpiresAt"),
      cell: ({ row }) =>
        row.original.toPlanExpiresAt
          ? new Date(row.original.toPlanExpiresAt).toLocaleDateString(i18n.language)
          : "—",
    },
    {
      accessorKey: "createdAt",
      header: t("planEvents.createdAt"),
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
          <h1 className="text-2xl font-bold tracking-tight">{t("planEvents.title")}</h1>
          <p className="text-sm text-muted-foreground">{t("planEvents.subtitle")}</p>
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
