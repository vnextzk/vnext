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
  type AdminUser,
  type AdminUserSortBy,
  type AdminUserSortOrder,
  fetchUsers,
  updateUserPlan,
  updateUserStatus,
} from "@/lib/admin-api";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { type ColumnDef, flexRender, getCoreRowModel, useReactTable } from "@tanstack/react-table";
import { ArrowDown, ArrowUp } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

const statusBadge = (status: string) => {
  const map: Record<
    string,
    { label: string; variant: "default" | "secondary" | "destructive" | "outline" }
  > = {
    active: { label: i18n.t("common.enabled"), variant: "default" },
    disabled: { label: i18n.t("common.disabled"), variant: "secondary" },
    banned: { label: i18n.t("users.status.banned"), variant: "destructive" },
  };
  const s = map[status] || { label: status, variant: "outline" as const };
  return <Badge variant={s.variant}>{s.label}</Badge>;
};

const registrationMethodBadge = (method: AdminUser["registrationMethod"]) => {
  const map: Record<
    AdminUser["registrationMethod"],
    { label: string; variant: "default" | "secondary" | "destructive" | "outline" }
  > = {
    email: { label: "Email", variant: "secondary" },
    github: { label: "GitHub", variant: "outline" },
    google: { label: "Google", variant: "default" },
  };
  const item = map[method] ?? map.email;
  return <Badge variant={item.variant}>{item.label}</Badge>;
};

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
  field: AdminUserSortBy;
  sortBy: AdminUserSortBy;
  sortOrder: AdminUserSortOrder;
  onSort: (field: AdminUserSortBy) => void;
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

export function UsersPage() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const urlSearch = useSearch({ strict: false });
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState(() => (urlSearch as { q?: string }).q || "");
  const [statusFilter, setStatusFilter] = useState("all");
  const [planFilter, setPlanFilter] = useState("all");
  const [sortBy, setSortBy] = useState<AdminUserSortBy>("created_at");
  const [sortOrder, setSortOrder] = useState<AdminUserSortOrder>("desc");
  const [editingUser, setEditingUser] = useState<AdminUser | null>(null);
  const [newPlan, setNewPlan] = useState("");
  const [durationMonths, setDurationMonths] = useState<number>(1);
  const [planNotify, setPlanNotify] = useState(true);
  const [statusAction, setStatusAction] = useState<{ user: AdminUser; status: string } | null>(
    null,
  );

  const { data, isLoading } = useQuery({
    queryKey: ["admin-users", page, search, statusFilter, planFilter, sortBy, sortOrder],
    queryFn: () =>
      fetchUsers({
        page,
        page_size: 20,
        q: search || undefined,
        status: statusFilter !== "all" ? statusFilter : undefined,
        plan: planFilter !== "all" ? planFilter : undefined,
        sort_by: sortBy,
        sort_order: sortOrder,
      }),
  });

  const updatePlanMutation = useMutation({
    mutationFn: ({
      userId,
      plan,
      planExpiresAt,
      notify,
    }: {
      userId: string;
      plan: string;
      planExpiresAt?: string | null;
      notify: boolean;
    }) =>
      updateUserPlan(userId, plan, planExpiresAt, {
        notify_user: notify,
      }),
    onSuccess: () => {
      toast.success(t("users.toast.planUpdated"));
      queryClient.invalidateQueries({ queryKey: ["admin-users"] });
      setEditingUser(null);
    },
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : t("users.toast.planUpdateFailed")),
  });

  const updateStatusMutation = useMutation({
    mutationFn: ({ userId, status }: { userId: string; status: string }) =>
      updateUserStatus(userId, status),
    onSuccess: () => {
      toast.success(t("users.toast.statusUpdated"));
      queryClient.invalidateQueries({ queryKey: ["admin-users"] });
      setStatusAction(null);
    },
    onError: () => toast.error(t("users.toast.updateFailed")),
  });

  const toggleSort = (field: AdminUserSortBy) => {
    setPage(1);
    if (sortBy === field) {
      setSortOrder((value) => (value === "desc" ? "asc" : "desc"));
      return;
    }
    setSortBy(field);
    setSortOrder("desc");
  };

  const columns: ColumnDef<AdminUser>[] = [
    {
      accessorKey: "id",
      header: t("users.id"),
      cell: ({ row }) => <span className="font-mono text-xs">{row.original.id}</span>,
    },
    { accessorKey: "username", header: t("users.username") },
    { accessorKey: "email", header: t("users.email") },
    {
      accessorKey: "registrationMethod",
      header: t("users.registrationMethod"),
      cell: ({ row }) => registrationMethodBadge(row.original.registrationMethod),
    },
    {
      accessorKey: "plan",
      header: t("users.plan"),
      cell: ({ row }) => (
        <Badge variant={row.original.plan === "pro" ? "default" : "secondary"}>
          {row.original.plan === "pro" ? "Pro" : "Free"}
        </Badge>
      ),
    },
    {
      accessorKey: "planExpiresAt",
      header: t("users.planExpiresAt"),
      cell: ({ row }) =>
        row.original.planExpiresAt
          ? new Date(row.original.planExpiresAt).toLocaleDateString(i18n.language)
          : "—",
    },
    {
      accessorKey: "status",
      header: t("common.status"),
      cell: ({ row }) => statusBadge(row.original.status),
    },
    {
      accessorKey: "createdAt",
      header: () => (
        <SortHeader
          field="created_at"
          label={t("users.createdAt")}
          sortBy={sortBy}
          sortOrder={sortOrder}
          onSort={toggleSort}
        />
      ),
      cell: ({ row }) => formatDateTime(row.original.createdAt),
    },
    {
      accessorKey: "lastActiveAt",
      header: () => (
        <SortHeader
          field="last_active_at"
          label={t("users.lastActiveAt")}
          sortBy={sortBy}
          sortOrder={sortOrder}
          onSort={toggleSort}
        />
      ),
      cell: ({ row }) => formatDateTime(row.original.lastActiveAt),
    },
    {
      id: "actions",
      header: t("common.actions"),
      cell: ({ row }) => (
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setEditingUser(row.original);
              setNewPlan(row.original.plan);
              setPlanNotify(true);
            }}
          >
            {t("users.editPlan")}
          </Button>
          {row.original.status === "active" ? (
            <Button
              variant="destructive"
              size="sm"
              onClick={() => setStatusAction({ user: row.original, status: "disabled" })}
            >
              {t("users.disable")}
            </Button>
          ) : (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setStatusAction({ user: row.original, status: "active" })}
            >
              {t("users.enable")}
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
          <h1 className="text-2xl font-bold tracking-tight">{t("users.title")}</h1>
        </div>
        <div className="mb-4 flex flex-wrap gap-4">
          <input
            className="flex h-9 w-64 rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm"
            placeholder={t("users.searchPlaceholder")}
            value={search}
            onChange={(e) => {
              const val = e.target.value;
              setSearch(val);
              setPage(1);
              navigate({
                to: "/users",
                search: { q: val || undefined } as never,
                replace: true,
              });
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
              <SelectValue placeholder={t("users.allStatus")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("table.filter.all")}</SelectItem>
              <SelectItem value="active">{t("common.enabled")}</SelectItem>
              <SelectItem value="disabled">{t("common.disabled")}</SelectItem>
              <SelectItem value="banned">{t("users.status.banned")}</SelectItem>
            </SelectContent>
          </Select>
          <Select
            value={planFilter}
            onValueChange={(v) => {
              setPlanFilter(v);
              setPage(1);
            }}
          >
            <SelectTrigger className="w-32">
              <SelectValue placeholder={t("users.allPlans")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("users.allPlans")}</SelectItem>
              <SelectItem value="free">Free</SelectItem>
              <SelectItem value="pro">Pro</SelectItem>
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
                    <div className="flex flex-col gap-2">
                      <Skeleton className="h-4 w-full" />
                      <Skeleton className="h-4 w-full" />
                      <Skeleton className="h-4 w-full" />
                    </div>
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

      <Dialog open={!!editingUser} onOpenChange={(o) => !o && setEditingUser(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("users.editPlan")}</DialogTitle>
            <DialogDescription>
              {t("users.userLabel", { username: editingUser?.username })}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="flex gap-2">
              <Select value={newPlan} onValueChange={setNewPlan}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="free">Free</SelectItem>
                  <SelectItem value="pro">Pro</SelectItem>
                </SelectContent>
              </Select>
              {newPlan === "pro" && (
                <Select
                  value={String(durationMonths)}
                  onValueChange={(v) => setDurationMonths(Number(v))}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                      <SelectItem key={m} value={String(m)}>
                        {t("users.months", { count: m })}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={planNotify}
                onChange={(e) => setPlanNotify(e.target.checked)}
              />
              {t("users.notifyPlanChange")}
            </label>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditingUser(null)}>
              {t("common.cancel")}
            </Button>
            <Button
              onClick={() => {
                if (!editingUser) return;
                let planExpiresAt: string | null = null;
                if (newPlan === "pro") {
                  const d = new Date();
                  d.setMonth(d.getMonth() + durationMonths);
                  planExpiresAt = d.toISOString();
                }
                updatePlanMutation.mutate({
                  userId: editingUser.id,
                  plan: newPlan,
                  planExpiresAt,
                  notify: planNotify,
                });
              }}
              loading={updatePlanMutation.isPending}
            >
              {t("common.confirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={!!statusAction} onOpenChange={(o) => !o && setStatusAction(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("confirm.title")}</DialogTitle>
            <DialogDescription>
              {t("users.confirmStatusChangeDesc", {
                username: statusAction?.user?.username,
                status:
                  statusAction?.status === "disabled" ? t("users.disable") : t("users.enable"),
              })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setStatusAction(null)}>
              {t("common.cancel")}
            </Button>
            <Button
              variant={statusAction?.status === "disabled" ? "destructive" : "default"}
              onClick={() =>
                statusAction &&
                updateStatusMutation.mutate({
                  userId: statusAction.user.id,
                  status: statusAction.status,
                })
              }
              loading={updateStatusMutation.isPending}
            >
              {t("common.confirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
