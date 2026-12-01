import { Header } from "@/components/layout/header";
import { Main } from "@/components/layout/main";
import { ProfileDropdown } from "@/components/profile-dropdown";
import { ThemeSwitch } from "@/components/theme-switch";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
  type AdminRedeemCode,
  bulkUpdateRedeemCodes,
  createRedeemCode,
  deleteRedeemCode,
  fetchRedeemCodes,
  updateRedeemCode,
  updateRedeemCodeStatus,
} from "@/lib/admin-api";
import { handleServerError } from "@/lib/handle-server-error";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type ColumnDef, flexRender, getCoreRowModel, useReactTable } from "@tanstack/react-table";
import { Copy, Trash2 } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

const statusBadge = (status: string) => {
  const map: Record<
    string,
    { label: string; variant: "default" | "secondary" | "destructive" | "outline" }
  > = {
    active: { label: i18n.t("redeemCodes.status.active"), variant: "default" },
    disabled: { label: i18n.t("redeemCodes.status.disabled"), variant: "secondary" },
  };
  const s = map[status] || { label: status, variant: "outline" as const };
  return <Badge variant={s.variant}>{s.label}</Badge>;
};

function numberInputValue(value: string) {
  return value === "" ? 0 : Number(value);
}

export function RedeemCodesPage() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState("all");
  const [usageStatusFilter, setUsageStatusFilter] = useState("all");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [newCode, setNewCode] = useState({
    plan: "pro",
    duration_days: 30,
    max_uses: 1,
    quantity: 1,
  });
  const [editTarget, setEditTarget] = useState<AdminRedeemCode | null>(null);
  const [editForm, setEditForm] = useState({
    duration_days: 30,
    max_uses: 1,
  });
  const [toggleTarget, setToggleTarget] = useState<AdminRedeemCode | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AdminRedeemCode | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["admin-redeem-codes", page, statusFilter, usageStatusFilter],
    queryFn: () =>
      fetchRedeemCodes({
        page,
        page_size: 20,
        status: statusFilter !== "all" ? statusFilter : undefined,
        usage_status: usageStatusFilter !== "all" ? usageStatusFilter : undefined,
      }),
  });

  const pageItems = data?.items || [];
  const pageIds = pageItems.map((item) => item.id);
  const selectedSet = new Set(selectedIds);
  const selectedItems = pageItems.filter((item) => selectedSet.has(item.id));
  const selectedCount = selectedIds.length;
  const isPageSelected = pageIds.length > 0 && pageIds.every((id) => selectedSet.has(id));
  const isPagePartiallySelected = pageIds.some((id) => selectedSet.has(id)) && !isPageSelected;

  const invalidateList = () => {
    queryClient.invalidateQueries({ queryKey: ["admin-redeem-codes"] });
  };

  const clearSelection = () => setSelectedIds([]);

  const createMutation = useMutation({
    mutationFn: createRedeemCode,
    onSuccess: (result) => {
      const count = result.items?.length ?? 1;
      toast.success(
        count > 1 ? t("redeemCodes.toast.bulkCreated", { count }) : t("redeemCodes.toast.created"),
      );
      invalidateList();
      setCreateOpen(false);
      setNewCode({ plan: "pro", duration_days: 30, max_uses: 1, quantity: 1 });
    },
    onError: handleServerError,
  });

  const toggleMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      updateRedeemCodeStatus(id, status),
    onSuccess: () => {
      toast.success(t("redeemCodes.toast.statusUpdated"));
      invalidateList();
      setToggleTarget(null);
    },
    onError: () => toast.error(t("redeemCodes.toast.failed")),
  });

  const updateMutation = useMutation({
    mutationFn: ({
      id,
      duration_days,
      max_uses,
    }: {
      id: string;
      duration_days: number;
      max_uses: number;
    }) => updateRedeemCode(id, { duration_days, max_uses }),
    onSuccess: () => {
      toast.success(t("redeemCodes.toast.updated"));
      invalidateList();
      setEditTarget(null);
    },
    onError: handleServerError,
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteRedeemCode(id),
    onSuccess: () => {
      toast.success(t("redeemCodes.toast.deleted"));
      invalidateList();
      setDeleteTarget(null);
      setSelectedIds((ids) => ids.filter((id) => id !== deleteTarget?.id));
    },
    onError: () => toast.error(t("redeemCodes.toast.failed")),
  });

  const bulkMutation = useMutation({
    mutationFn: bulkUpdateRedeemCodes,
    onSuccess: (_result, variables) => {
      toast.success(
        variables.action === "delete"
          ? t("redeemCodes.toast.bulkDeleted", { count: variables.ids.length })
          : t(
              variables.status === "active"
                ? "redeemCodes.toast.bulkEnabled"
                : "redeemCodes.toast.bulkDisabled",
              { count: variables.ids.length },
            ),
      );
      invalidateList();
      clearSelection();
      setBulkDeleteOpen(false);
    },
    onError: handleServerError,
  });

  const togglePageSelection = (checked: boolean) => {
    setSelectedIds((ids) => {
      const next = new Set(ids);
      if (checked) {
        for (const id of pageIds) {
          next.add(id);
        }
      } else {
        for (const id of pageIds) {
          next.delete(id);
        }
      }
      return [...next];
    });
  };

  const toggleRowSelection = (id: string, checked: boolean) => {
    setSelectedIds((ids) =>
      checked ? [...new Set([...ids, id])] : ids.filter((item) => item !== id),
    );
  };

  const copySelectedCodes = async () => {
    const codes = selectedItems.map((item) => item.code);
    if (codes.length === 0) {
      toast.error(t("redeemCodes.toast.noneSelected"));
      return;
    }
    await navigator.clipboard.writeText(codes.join("\n"));
    toast.success(t("redeemCodes.toast.copied", { count: codes.length }));
  };

  const openEdit = (redeemCode: AdminRedeemCode) => {
    setEditTarget(redeemCode);
    setEditForm({
      duration_days: redeemCode.durationDays,
      max_uses: redeemCode.maxUses,
    });
  };

  const submitEdit = () => {
    if (!editTarget) return;
    if (!editForm.duration_days || editForm.duration_days < 1) {
      toast.error(t("redeemCodes.validation.durationPositive"));
      return;
    }
    if (!editForm.max_uses || editForm.max_uses < 1) {
      toast.error(t("redeemCodes.validation.maxUsesPositive"));
      return;
    }
    if (editForm.max_uses < editTarget.usedCount) {
      toast.error(t("redeemCodes.validation.maxUsesBelowUsed"));
      return;
    }
    updateMutation.mutate({
      id: editTarget.id,
      duration_days: editForm.duration_days,
      max_uses: editForm.max_uses,
    });
  };

  const columns: ColumnDef<AdminRedeemCode>[] = [
    {
      id: "select",
      header: () => (
        <Checkbox
          checked={isPageSelected || (isPagePartiallySelected ? "indeterminate" : false)}
          onCheckedChange={(value) => togglePageSelection(value === true)}
          aria-label={t("redeemCodes.aria.selectPage")}
        />
      ),
      cell: ({ row }) => (
        <Checkbox
          checked={selectedSet.has(row.original.id)}
          onCheckedChange={(value) => toggleRowSelection(row.original.id, value === true)}
          aria-label={t("redeemCodes.aria.selectCode", { code: row.original.code })}
        />
      ),
    },
    { accessorKey: "code", header: t("redeemCodes.code") },
    {
      accessorKey: "plan",
      header: t("redeemCodes.plan"),
      cell: () => <Badge variant="default">Pro</Badge>,
    },
    { accessorKey: "durationDays", header: t("redeemCodes.durationDays") },
    { accessorKey: "maxUses", header: t("redeemCodes.maxUses") },
    { accessorKey: "usedCount", header: t("redeemCodes.usedCount") },
    {
      accessorKey: "status",
      header: t("common.status"),
      cell: ({ row }) => statusBadge(row.original.status),
    },
    {
      accessorKey: "createdAt",
      header: t("common.createdAt"),
      cell: ({ row }) => new Date(row.original.createdAt).toLocaleDateString(i18n.language),
    },
    {
      id: "actions",
      header: t("common.actions"),
      cell: ({ row }) => (
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => openEdit(row.original)}>
            {t("common.edit")}
          </Button>
          <Button variant="outline" size="sm" onClick={() => setToggleTarget(row.original)}>
            {row.original.status === "active" ? t("redeemCodes.disable") : t("redeemCodes.enable")}
          </Button>
          <Button variant="outline" size="sm" onClick={() => setDeleteTarget(row.original)}>
            {t("common.delete")}
          </Button>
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
        <div className="mb-4 flex items-center justify-between">
          <h1 className="text-2xl font-bold tracking-tight">{t("redeemCodes.title")}</h1>
          <Button onClick={() => setCreateOpen(true)}>{t("redeemCodes.create")}</Button>
        </div>
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <Select
            value={statusFilter}
            onValueChange={(v) => {
              setStatusFilter(v);
              setPage(1);
              clearSelection();
            }}
          >
            <SelectTrigger className="w-32">
              <SelectValue placeholder={t("redeemCodes.allStatus")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("table.filter.all")}</SelectItem>
              <SelectItem value="active">{t("common.enabled")}</SelectItem>
              <SelectItem value="disabled">{t("common.disabled")}</SelectItem>
            </SelectContent>
          </Select>
          <Select
            value={usageStatusFilter}
            onValueChange={(v) => {
              setUsageStatusFilter(v);
              setPage(1);
              clearSelection();
            }}
          >
            <SelectTrigger className="w-36">
              <SelectValue placeholder={t("redeemCodes.allUsageStatus")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("redeemCodes.allUsageStatus")}</SelectItem>
              <SelectItem value="unused">{t("redeemCodes.usageStatus.unused")}</SelectItem>
              <SelectItem value="used">{t("redeemCodes.usageStatus.used")}</SelectItem>
              <SelectItem value="available">{t("redeemCodes.usageStatus.available")}</SelectItem>
              <SelectItem value="exhausted">{t("redeemCodes.usageStatus.exhausted")}</SelectItem>
            </SelectContent>
          </Select>
          {selectedCount > 0 && (
            <div className="ml-auto flex flex-wrap items-center gap-2">
              <span className="text-sm text-muted-foreground">
                {t("redeemCodes.selectedCount", { count: selectedCount })}
              </span>
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  bulkMutation.mutate({ action: "status", ids: selectedIds, status: "active" })
                }
                loading={bulkMutation.isPending}
              >
                {t("redeemCodes.bulkEnable")}
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  bulkMutation.mutate({ action: "status", ids: selectedIds, status: "disabled" })
                }
                loading={bulkMutation.isPending}
              >
                {t("redeemCodes.bulkDisable")}
              </Button>
              <Button variant="outline" size="sm" onClick={copySelectedCodes}>
                <Copy />
                {t("redeemCodes.bulkCopy")}
              </Button>
              <Button variant="outline" size="sm" onClick={() => setBulkDeleteOpen(true)}>
                <Trash2 />
                {t("redeemCodes.bulkDelete")}
              </Button>
            </div>
          )}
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
              onClick={() => {
                setPage(page - 1);
                clearSelection();
              }}
            >
              {t("table.previous")}
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={!data || page * 20 >= (data?.total || 0)}
              onClick={() => {
                setPage(page + 1);
                clearSelection();
              }}
            >
              {t("table.next")}
            </Button>
          </div>
        </div>
      </Main>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("redeemCodes.create")}</DialogTitle>
            <DialogDescription>{t("redeemCodes.createDescription")}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>{t("redeemCodes.durationDays")}</Label>
              <Input
                type="number"
                value={newCode.duration_days}
                onChange={(e) =>
                  setNewCode({ ...newCode, duration_days: numberInputValue(e.target.value) })
                }
              />
            </div>
            <div className="space-y-2">
              <Label>{t("redeemCodes.maxUses")}</Label>
              <Input
                type="number"
                value={newCode.max_uses}
                onChange={(e) =>
                  setNewCode({ ...newCode, max_uses: numberInputValue(e.target.value) })
                }
              />
            </div>
            <div className="space-y-2">
              <Label>{t("redeemCodes.quantity")}</Label>
              <Input
                type="number"
                min={1}
                max={100}
                value={newCode.quantity}
                onChange={(e) =>
                  setNewCode({ ...newCode, quantity: numberInputValue(e.target.value) })
                }
              />
              <p className="text-xs text-muted-foreground">
                {t("redeemCodes.createLimit", { count: 100 })}
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>
              {t("common.cancel")}
            </Button>
            <Button
              onClick={() => createMutation.mutate(newCode)}
              loading={createMutation.isPending}
              disabled={
                !newCode.duration_days ||
                !newCode.quantity ||
                newCode.quantity < 1 ||
                newCode.quantity > 100 ||
                createMutation.isPending
              }
            >
              {t("common.create")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!editTarget} onOpenChange={(open) => !open && setEditTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("redeemCodes.edit")}</DialogTitle>
            <DialogDescription>
              {t("redeemCodes.editDescription", { code: editTarget?.code })}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>{t("redeemCodes.durationDays")}</Label>
              <Input
                type="number"
                min={1}
                max={3650}
                value={editForm.duration_days}
                onChange={(e) =>
                  setEditForm((prev) => ({
                    ...prev,
                    duration_days: numberInputValue(e.target.value),
                  }))
                }
              />
            </div>
            <div className="space-y-2">
              <Label>{t("redeemCodes.maxUses")}</Label>
              <Input
                type="number"
                min={Math.max(1, editTarget?.usedCount ?? 0)}
                max={10000}
                value={editForm.max_uses}
                onChange={(e) =>
                  setEditForm((prev) => ({
                    ...prev,
                    max_uses: numberInputValue(e.target.value),
                  }))
                }
              />
              <p className="text-xs text-muted-foreground">
                {t("redeemCodes.usedCountHint", { count: editTarget?.usedCount ?? 0 })}
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditTarget(null)}>
              {t("common.cancel")}
            </Button>
            <Button
              onClick={submitEdit}
              loading={updateMutation.isPending}
              disabled={
                updateMutation.isPending ||
                !editForm.duration_days ||
                !editForm.max_uses ||
                editForm.max_uses < (editTarget?.usedCount ?? 0)
              }
            >
              {t("common.save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!toggleTarget} onOpenChange={(o) => !o && setToggleTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("confirm.title")}</DialogTitle>
            <DialogDescription>
              {t("redeemCodes.confirmStatusDesc", {
                action:
                  toggleTarget?.status === "active"
                    ? t("redeemCodes.disable")
                    : t("redeemCodes.enable"),
                code: toggleTarget?.code,
              })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setToggleTarget(null)}>
              {t("common.cancel")}
            </Button>
            <Button
              variant={toggleTarget?.status === "active" ? "destructive" : "default"}
              onClick={() =>
                toggleTarget &&
                toggleMutation.mutate({
                  id: toggleTarget.id,
                  status: toggleTarget.status === "active" ? "disabled" : "active",
                })
              }
              loading={toggleMutation.isPending}
            >
              {t("common.confirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={!!deleteTarget} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("redeemCodes.deleteTitle")}</DialogTitle>
            <DialogDescription>
              {t("redeemCodes.deleteDescription", { code: deleteTarget?.code })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteTarget(null)}>
              {t("common.cancel")}
            </Button>
            <Button
              variant="destructive"
              onClick={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
              loading={deleteMutation.isPending}
            >
              {t("redeemCodes.confirmDelete")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={bulkDeleteOpen} onOpenChange={setBulkDeleteOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("redeemCodes.bulkDeleteTitle")}</DialogTitle>
            <DialogDescription>
              {t("redeemCodes.bulkDeleteDescription", { count: selectedCount })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setBulkDeleteOpen(false)}>
              {t("common.cancel")}
            </Button>
            <Button
              variant="outline"
              onClick={() => bulkMutation.mutate({ action: "delete", ids: selectedIds })}
              loading={bulkMutation.isPending}
              disabled={selectedCount === 0 || bulkMutation.isPending}
            >
              {t("redeemCodes.confirmDelete")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
