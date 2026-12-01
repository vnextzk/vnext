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
import { type AdminOrder, fetchOrders } from "@/lib/admin-api";
import { useQuery } from "@tanstack/react-query";
import { Link, useSearch } from "@tanstack/react-router";
import { type ColumnDef, flexRender, getCoreRowModel, useReactTable } from "@tanstack/react-table";
import { Check, Copy } from "lucide-react";
import { type ChangeEvent, useCallback, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

const statusBadge = (status: string) => {
  const map: Record<
    string,
    { label: string; variant: "default" | "secondary" | "destructive" | "outline" }
  > = {
    pending: { label: i18n.t("orders.status.pending"), variant: "secondary" },
    paid: { label: i18n.t("orders.status.paid"), variant: "default" },
    closed: { label: i18n.t("orders.status.closed"), variant: "outline" },
    refunded: { label: i18n.t("orders.status.refunded"), variant: "destructive" },
  };
  const s = map[status] || { label: status, variant: "outline" as const };
  return <Badge variant={s.variant}>{s.label}</Badge>;
};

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

function DateFilterInput({
  value,
  onChange,
  label,
  placeholder,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
  placeholder: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const openPicker = () => {
    const input = inputRef.current;
    if (!input) return;
    if (typeof input.showPicker === "function") {
      input.showPicker();
    } else {
      input.focus();
      input.click();
    }
  };
  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    onChange(event.target.value);
  };

  return (
    <button
      type="button"
      className="relative h-9 min-w-36 rounded-md border border-input bg-transparent px-3 py-1 text-left text-sm shadow-sm"
      onClick={openPicker}
      aria-label={label}
    >
      <span className={value ? "text-foreground" : "text-muted-foreground"}>
        {value || placeholder}
      </span>
      <input
        ref={inputRef}
        type="date"
        aria-label={label}
        className="pointer-events-none absolute inset-0 h-full w-full cursor-pointer opacity-0"
        value={value}
        onChange={handleChange}
        tabIndex={-1}
      />
    </button>
  );
}

export function OrdersPage() {
  const { t } = useTranslation();
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState("all");
  const [billingFilter, setBillingFilter] = useState("all");
  const urlSearch = useSearch({ strict: false });
  const [orderIdFilter, setOrderIdFilter] = useState(
    () => (urlSearch as { order_id?: string }).order_id || "",
  );
  const [username, setUsername] = useState("");
  const [createdFrom, setCreatedFrom] = useState("");
  const [createdTo, setCreatedTo] = useState("");
  const [paidFrom, setPaidFrom] = useState("");
  const [paidTo, setPaidTo] = useState("");

  const { data, isLoading } = useQuery({
    queryKey: [
      "admin-orders",
      page,
      statusFilter,
      billingFilter,
      username,
      orderIdFilter,
      createdFrom,
      createdTo,
      paidFrom,
      paidTo,
    ],
    queryFn: () =>
      fetchOrders({
        page,
        page_size: 20,
        status: statusFilter !== "all" ? statusFilter : undefined,
        billing_period: billingFilter !== "all" ? billingFilter : undefined,
        order_id: orderIdFilter || undefined,
        username: username || undefined,
        created_from: createdFrom || undefined,
        created_to: createdTo || undefined,
        paid_from: paidFrom || undefined,
        paid_to: paidTo || undefined,
      }),
  });

  const columns: ColumnDef<AdminOrder>[] = [
    {
      accessorKey: "id",
      header: t("orders.id"),
      cell: ({ row }) => <span className="font-mono text-xs">{row.original.id.slice(0, 12)}…</span>,
    },
    {
      accessorKey: "outTradeNo",
      header: t("orders.outTradeNo"),
      cell: ({ row }) => <CopyText text={row.original.outTradeNo} copyLabel={t("orders.copy")} />,
    },
    {
      accessorKey: "providerTradeNo",
      header: t("orders.providerTradeNo"),
      cell: ({ row }) =>
        row.original.providerTradeNo ? (
          <CopyText text={row.original.providerTradeNo} copyLabel={t("orders.copy")} />
        ) : (
          "—"
        ),
    },
    {
      accessorKey: "username",
      header: t("orders.username"),
      cell: ({ row }) => row.original.username ?? row.original.userId.slice(0, 8),
    },
    {
      accessorKey: "plan",
      header: t("orders.plan"),
      cell: ({ row }) => (
        <Badge variant={row.original.plan === "pro" ? "default" : "secondary"}>
          {row.original.plan.toUpperCase()}
        </Badge>
      ),
    },
    {
      accessorKey: "billingPeriod",
      header: t("orders.billingPeriod"),
      cell: ({ row }) =>
        row.original.billingPeriod === "yearly"
          ? t("orders.billing.yearly")
          : t("orders.billing.monthly"),
    },
    {
      accessorKey: "amountCents",
      header: t("orders.amount"),
      cell: ({ row }) => {
        const payCurrency = row.original.payCurrency || row.original.currency;
        const payAmount = row.original.payAmountCents || row.original.amountCents;
        const baseCurrency = row.original.baseCurrency || row.original.currency;
        const baseAmount = row.original.baseAmountCents || row.original.amountCents;
        return (
          <div className="space-y-0.5">
            <div className="font-medium">
              {payCurrency} {(payAmount / 100).toFixed(2)}
            </div>
            {payCurrency !== baseCurrency && (
              <div className="text-xs text-muted-foreground">
                {baseCurrency} {(baseAmount / 100).toFixed(2)}
              </div>
            )}
          </div>
        );
      },
    },
    { accessorKey: "paymentType", header: t("orders.paymentType") },
    {
      accessorKey: "status",
      header: t("common.status"),
      cell: ({ row }) => statusBadge(row.original.status),
    },
    {
      accessorKey: "createdAt",
      header: t("orders.createdAt"),
      cell: ({ row }) => new Date(row.original.createdAt).toLocaleString(i18n.language),
    },
    {
      accessorKey: "paidAt",
      header: t("orders.paidAt"),
      cell: ({ row }) =>
        row.original.paidAt ? new Date(row.original.paidAt).toLocaleString(i18n.language) : "—",
    },
    {
      id: "paymentEvents",
      header: t("orders.paymentEvents"),
      cell: ({ row }) => (
        <Link
          to="/payment-events"
          search={{ order_id: row.original.id }}
          className="text-blue-600 hover:underline dark:text-blue-400 text-xs"
        >
          {t("orders.viewCallbacks")}
        </Link>
      ),
    },
  ];

  const resetFilters = () => {
    setStatusFilter("all");
    setBillingFilter("all");
    setOrderIdFilter("");
    setUsername("");
    setCreatedFrom("");
    setCreatedTo("");
    setPaidFrom("");
    setPaidTo("");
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
          <h1 className="text-2xl font-bold tracking-tight">{t("orders.title")}</h1>
        </div>
        <div className="mb-4 rounded-md border p-4 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <input
                className="h-9 w-40 rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm"
                placeholder={t("orders.searchOrderId")}
                value={orderIdFilter}
                onChange={(e) => {
                  setOrderIdFilter(e.target.value);
                  setPage(1);
                }}
              />
              <input
                className="h-9 w-40 rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm"
                placeholder={t("orders.searchUsername")}
                value={username}
                onChange={(e) => {
                  setUsername(e.target.value);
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
                  <SelectValue placeholder={t("orders.allStatus")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t("table.filter.all")}</SelectItem>
                  <SelectItem value="pending">{t("orders.status.pending")}</SelectItem>
                  <SelectItem value="paid">{t("orders.status.paid")}</SelectItem>
                  <SelectItem value="closed">{t("orders.status.closed")}</SelectItem>
                </SelectContent>
              </Select>
              <Select
                value={billingFilter}
                onValueChange={(v) => {
                  setBillingFilter(v);
                  setPage(1);
                }}
              >
                <SelectTrigger className="w-28">
                  <SelectValue placeholder={t("orders.billingPeriod")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t("orders.allPeriods")}</SelectItem>
                  <SelectItem value="monthly">{t("orders.billing.monthly")}</SelectItem>
                  <SelectItem value="yearly">{t("orders.billing.yearly")}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <Button variant="outline" size="sm" onClick={resetFilters} className="flex-shrink-0">
              {t("common.reset")}
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="min-w-20 text-right text-xs text-muted-foreground">
                {t("orders.createdRange")}
              </span>
              <DateFilterInput
                value={createdFrom}
                onChange={(value) => {
                  setCreatedFrom(value);
                  setPage(1);
                }}
                label={t("orders.createdFrom")}
                placeholder={t("orders.datePlaceholder")}
              />
              <span className="text-xs text-muted-foreground">
                {t("orders.dateRangeSeparator")}
              </span>
              <DateFilterInput
                value={createdTo}
                onChange={(value) => {
                  setCreatedTo(value);
                  setPage(1);
                }}
                label={t("orders.createdTo")}
                placeholder={t("orders.datePlaceholder")}
              />
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="min-w-20 text-right text-xs text-muted-foreground">
                {t("orders.paidRange")}
              </span>
              <DateFilterInput
                value={paidFrom}
                onChange={(value) => {
                  setPaidFrom(value);
                  setPage(1);
                }}
                label={t("orders.paidFrom")}
                placeholder={t("orders.datePlaceholder")}
              />
              <span className="text-xs text-muted-foreground">
                {t("orders.dateRangeSeparator")}
              </span>
              <DateFilterInput
                value={paidTo}
                onChange={(value) => {
                  setPaidTo(value);
                  setPage(1);
                }}
                label={t("orders.paidTo")}
                placeholder={t("orders.datePlaceholder")}
              />
            </div>
          </div>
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
