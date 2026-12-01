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
import { type AdminPaymentEvent, fetchPaymentEvents } from "@/lib/admin-api";
import { useQuery } from "@tanstack/react-query";
import { useSearch } from "@tanstack/react-router";
import { Link } from "@tanstack/react-router";
import { type ColumnDef, flexRender, getCoreRowModel, useReactTable } from "@tanstack/react-table";
import { Check, Copy } from "lucide-react";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";

function CopyBtn({ text, copyLabel }: { text: string; copyLabel: string }) {
  const [copied, setCopied] = useState(false);
  const copy = useCallback(() => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }, [text]);
  return (
    <button
      type="button"
      onClick={copy}
      className="text-muted-foreground hover:text-foreground transition-colors flex-shrink-0"
      title={copyLabel}
    >
      {copied ? <Check className="h-3 w-3 text-green-500" /> : <Copy className="h-3 w-3" />}
    </button>
  );
}

function CopyText({ text, copyLabel }: { text: string; copyLabel: string }) {
  const [copied, setCopied] = useState(false);
  const copy = useCallback(() => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }, [text]);
  return (
    <span className="inline-flex items-center gap-1 font-mono text-xs">
      <span className="block max-w-[100px] truncate" title={text}>
        {text}
      </span>
      <button
        type="button"
        onClick={copy}
        className="text-muted-foreground hover:text-foreground transition-colors flex-shrink-0"
        title={copyLabel}
      >
        {copied ? <Check className="h-3 w-3 text-green-500" /> : <Copy className="h-3 w-3" />}
      </button>
    </span>
  );
}

export function PaymentEventsPage() {
  const { t } = useTranslation();
  const [page, setPage] = useState(1);
  const urlSearch = useSearch({ strict: false });
  const [orderId, setOrderId] = useState(() => (urlSearch as { order_id?: string }).order_id || "");
  const [outTradeNo, setOutTradeNo] = useState("");
  const [providerTradeNo, setProviderTradeNo] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const { data, isLoading } = useQuery({
    queryKey: ["admin-payment-events", page, orderId, outTradeNo, providerTradeNo, statusFilter],
    queryFn: () =>
      fetchPaymentEvents({
        page,
        page_size: 20,
        order_id: orderId || undefined,
        out_trade_no: outTradeNo || undefined,
        provider_trade_no: providerTradeNo || undefined,
        status: statusFilter !== "all" ? statusFilter : undefined,
      }),
  });

  const columns: ColumnDef<AdminPaymentEvent>[] = [
    {
      accessorKey: "id",
      header: "ID",
      cell: ({ row }) => <CopyText text={row.original.id} copyLabel={t("paymentEvents.copy")} />,
    },
    {
      accessorKey: "orderId",
      header: t("paymentEvents.orderId"),
      cell: ({ row }) => (
        <span className="inline-flex items-center gap-1 font-mono text-xs">
          <Link
            to="/orders"
            search={{ order_id: row.original.orderId }}
            className="block max-w-[100px] truncate text-blue-600 hover:underline dark:text-blue-400"
            title={row.original.orderId}
          >
            {row.original.orderId}
          </Link>
          <CopyBtn text={row.original.orderId} copyLabel={t("paymentEvents.copy")} />
        </span>
      ),
    },
    {
      accessorKey: "outTradeNo",
      header: t("paymentEvents.outTradeNo"),
      cell: ({ row }) =>
        row.original.outTradeNo ? (
          <CopyText text={row.original.outTradeNo} copyLabel={t("paymentEvents.copy")} />
        ) : (
          "—"
        ),
    },
    {
      accessorKey: "providerTradeNo",
      header: t("paymentEvents.providerTradeNo"),
      cell: ({ row }) =>
        row.original.providerTradeNo ? (
          <CopyText text={row.original.providerTradeNo} copyLabel={t("paymentEvents.copy")} />
        ) : (
          "—"
        ),
    },
    { accessorKey: "provider", header: t("paymentEvents.provider") },
    {
      accessorKey: "eventType",
      header: t("paymentEvents.eventType"),
      cell: ({ row }) => <Badge variant="outline">{row.original.eventType}</Badge>,
    },
    { accessorKey: "status", header: t("common.status") },
    {
      accessorKey: "signatureValid",
      header: t("paymentEvents.signatureValid"),
      cell: ({ row }) =>
        row.original.signatureValid ? (
          <Badge variant="default">{t("paymentEvents.signature.passed")}</Badge>
        ) : (
          <Badge variant="destructive">{t("paymentEvents.signature.failed")}</Badge>
        ),
    },
    {
      accessorKey: "createdAt",
      header: t("paymentEvents.createdAt"),
      cell: ({ row }) => new Date(row.original.createdAt).toLocaleString(i18n.language),
    },
  ];

  const resetFilters = () => {
    setOrderId("");
    setOutTradeNo("");
    setProviderTradeNo("");
    setStatusFilter("all");
    setPage(1);
  };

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
          <h1 className="text-2xl font-bold tracking-tight">{t("paymentEvents.title")}</h1>
          <p className="text-sm text-muted-foreground">{t("paymentEvents.subtitle")}</p>
        </div>
        <div className="mb-4 flex flex-wrap gap-3">
          <input
            className="flex h-9 w-40 rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm"
            placeholder={t("paymentEvents.searchOrderId")}
            value={orderId}
            onChange={(e) => {
              setOrderId(e.target.value);
              setPage(1);
            }}
          />
          <input
            className="flex h-9 w-40 rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm"
            placeholder={t("paymentEvents.searchOutTradeNo")}
            value={outTradeNo}
            onChange={(e) => {
              setOutTradeNo(e.target.value);
              setPage(1);
            }}
          />
          <input
            className="flex h-9 w-40 rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm"
            placeholder={t("paymentEvents.searchProviderTradeNo")}
            value={providerTradeNo}
            onChange={(e) => {
              setProviderTradeNo(e.target.value);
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
            <SelectTrigger className="w-28">
              <SelectValue placeholder={t("paymentEvents.allStatus")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("table.filter.all")}</SelectItem>
              <SelectItem value="success">{t("paymentEvents.status.success")}</SelectItem>
              <SelectItem value="failed">{t("paymentEvents.status.failed")}</SelectItem>
            </SelectContent>
          </Select>
          <Button variant="outline" size="sm" onClick={resetFilters}>
            {t("paymentEvents.resetFilters")}
          </Button>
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
