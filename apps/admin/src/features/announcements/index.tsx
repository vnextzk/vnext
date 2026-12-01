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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import i18n from "@/i18n";
import {
  type AdminAnnouncement,
  type LocalizedText,
  createAnnouncement,
  deleteAnnouncement,
  fetchAnnouncements,
  localizeAnnouncement,
  updateAnnouncement,
  updateAnnouncementStatus,
} from "@/lib/admin-api";
import { handleServerError } from "@/lib/handle-server-error";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type ColumnDef, flexRender, getCoreRowModel, useReactTable } from "@tanstack/react-table";
import { Sparkles } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

const LOCALES = ["zh-CN", "en", "zh-TW", "ja", "ko"] as const;

function emptyLocalized(): LocalizedText {
  const obj: LocalizedText = {};
  for (const l of LOCALES) obj[l] = "";
  return obj;
}

type AnnouncementForm = {
  title: LocalizedText;
  content: LocalizedText;
  level: "info" | "warning" | "critical";
  status: "draft" | "published" | "archived";
};

const emptyForm: AnnouncementForm = {
  title: emptyLocalized(),
  content: emptyLocalized(),
  level: "info",
  status: "draft",
};

function statusBadge(status: AdminAnnouncement["status"] | string | null | undefined) {
  const map = {
    draft: { label: i18n.t("announcements.status.draft"), variant: "secondary" as const },
    published: { label: i18n.t("announcements.status.published"), variant: "default" as const },
    archived: { label: i18n.t("announcements.status.archived"), variant: "outline" as const },
  };
  const item = status ? map[status as AdminAnnouncement["status"]] : undefined;
  if (!item) return <Badge variant="outline">{status || i18n.t("common.unknown")}</Badge>;
  return <Badge variant={item.variant}>{item.label}</Badge>;
}

function levelBadge(level: AdminAnnouncement["level"] | string | null | undefined) {
  const map = {
    info: { label: i18n.t("announcements.level.info"), variant: "secondary" as const },
    warning: { label: i18n.t("announcements.level.warning"), variant: "outline" as const },
    critical: { label: i18n.t("announcements.level.error"), variant: "destructive" as const },
  };
  const item = level ? map[level as AdminAnnouncement["level"]] : undefined;
  if (!item) return <Badge variant="outline">{level || i18n.t("common.unknown")}</Badge>;
  return <Badge variant={item.variant}>{item.label}</Badge>;
}

function formatDateTime(value: string | number | null | undefined) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  const pad = (part: number) => part.toString().padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}

function firstIncompleteLocale(title: LocalizedText, content: LocalizedText) {
  return LOCALES.find((locale) => !title[locale]?.trim() || !content[locale]?.trim());
}

export function AnnouncementsPage() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState("all");
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<AdminAnnouncement | null>(null);
  const [form, setForm] = useState<AnnouncementForm>(emptyForm);
  const [deleteTarget, setDeleteTarget] = useState<AdminAnnouncement | null>(null);
  const [localeTab, setLocaleTab] = useState<string>("zh-CN");

  const { data, isError, isLoading } = useQuery({
    queryKey: ["admin-announcements", page, statusFilter],
    queryFn: () =>
      fetchAnnouncements({
        page,
        page_size: 20,
        status: statusFilter === "all" ? undefined : statusFilter,
      }),
  });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["admin-announcements"] });

  const createMutation = useMutation({
    mutationFn: createAnnouncement,
    onSuccess: () => {
      toast.success(t("announcements.toast.created"));
      invalidate();
      setFormOpen(false);
    },
    onError: () => toast.error(t("announcements.toast.failed")),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: AnnouncementForm }) =>
      updateAnnouncement(id, data),
    onSuccess: () => {
      toast.success(t("announcements.toast.updated"));
      invalidate();
      setFormOpen(false);
      setEditing(null);
    },
    onError: () => toast.error(t("announcements.toast.failed")),
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: AdminAnnouncement["status"] }) =>
      updateAnnouncementStatus(id, status),
    onSuccess: () => {
      toast.success(t("announcements.toast.statusUpdated"));
      invalidate();
    },
    onError: () => toast.error(t("announcements.toast.statusFailed")),
  });

  const deleteMutation = useMutation({
    mutationFn: deleteAnnouncement,
    onSuccess: () => {
      toast.success(t("announcements.toast.deleted"));
      invalidate();
      setDeleteTarget(null);
    },
    onError: () => toast.error(t("announcements.toast.failed")),
  });

  const localizeMutation = useMutation({
    mutationFn: localizeAnnouncement,
    onSuccess: (result) => {
      setForm((previous) => {
        const title = { ...previous.title };
        const content = { ...previous.content };
        for (const locale of LOCALES) {
          if (locale === "zh-CN") continue;
          if (result.items.title[locale]) title[locale] = result.items.title[locale];
          if (result.items.content[locale]) content[locale] = result.items.content[locale];
        }
        return { ...previous, title, content };
      });
      setLocaleTab("en");
      toast.success(t("announcements.toast.localized"));
    },
    onError: handleServerError,
  });

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm);
    setLocaleTab("zh-CN");
    setFormOpen(true);
  };
  const openEdit = (a: AdminAnnouncement) => {
    setEditing(a);
    setForm({ title: a.title, content: a.content, level: a.level, status: a.status });
    setLocaleTab("zh-CN");
    setFormOpen(true);
  };

  const submit = () => {
    const incompleteLocale = firstIncompleteLocale(form.title, form.content);
    if (incompleteLocale) {
      toast.error(
        t("announcements.toast.allLocalesRequired", { locale: t(`locale.${incompleteLocale}`) }),
      );
      setLocaleTab(incompleteLocale);
      return;
    }
    if (editing) {
      updateMutation.mutate({ id: editing.id, data: form });
    } else {
      createMutation.mutate(form);
    }
  };

  const localizeSource = () => {
    const sourceTitle = form.title["zh-CN"]?.trim();
    const sourceContent = form.content["zh-CN"]?.trim();
    if (!sourceTitle || !sourceContent) {
      toast.error(t("announcements.toast.sourceRequired"));
      setLocaleTab("zh-CN");
      return;
    }
    localizeMutation.mutate({
      source_title: sourceTitle,
      source_content: sourceContent,
      target_locales: [...LOCALES],
    });
  };

  const columns: ColumnDef<AdminAnnouncement>[] = [
    {
      accessorKey: "title",
      header: t("announcements.titleField"),
      cell: ({ row }) =>
        row.original.title?.["zh-CN"] ||
        row.original.title?.en ||
        Object.values(row.original.title || {})[0] ||
        "",
    },
    {
      accessorKey: "level",
      header: t("announcements.level"),
      cell: ({ row }) => levelBadge(row.original.level),
    },
    {
      accessorKey: "status",
      header: t("common.status"),
      cell: ({ row }) => statusBadge(row.original.status),
    },
    {
      accessorKey: "createdAt",
      header: t("announcements.createdAt"),
      cell: ({ row }) => formatDateTime(row.original.createdAt),
    },
    {
      id: "actions",
      header: t("common.actions"),
      cell: ({ row }) => {
        const a = row.original;
        return (
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => openEdit(a)}>
              {t("common.edit")}
            </Button>
            {a.status === "draft" && (
              <Button
                size="sm"
                onClick={() => statusMutation.mutate({ id: a.id, status: "published" })}
              >
                {t("announcements.action.publish")}
              </Button>
            )}
            {a.status === "published" && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => statusMutation.mutate({ id: a.id, status: "archived" })}
              >
                {t("announcements.action.archive")}
              </Button>
            )}
            {a.status === "archived" && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => statusMutation.mutate({ id: a.id, status: "draft" })}
              >
                {t("announcements.action.restoreDraft")}
              </Button>
            )}
            <Button variant="destructive" size="sm" onClick={() => setDeleteTarget(a)}>
              {t("common.delete")}
            </Button>
          </div>
        );
      },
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
          <h1 className="text-2xl font-bold tracking-tight">{t("announcements.title")}</h1>
          <Button onClick={openCreate}>{t("announcements.create")}</Button>
        </div>
        <div className="mb-4">
          <Select
            value={statusFilter}
            onValueChange={(v) => {
              setStatusFilter(v);
              setPage(1);
            }}
          >
            <SelectTrigger className="w-32">
              <SelectValue placeholder={t("announcements.allStatus")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("table.filter.all")}</SelectItem>
              <SelectItem value="draft">{t("announcements.status.draft")}</SelectItem>
              <SelectItem value="published">{t("announcements.status.published")}</SelectItem>
              <SelectItem value="archived">{t("announcements.status.archived")}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="rounded-md border">
          <Table>
            <TableHeader>
              {table.getHeaderGroups().map((group) => (
                <TableRow key={group.id}>
                  {group.headers.map((header) => (
                    <TableHead key={header.id}>
                      {flexRender(header.column.columnDef.header, header.getContext())}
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
              ) : isError ? (
                <TableRow>
                  <TableCell
                    colSpan={columns.length}
                    className="h-32 text-center text-muted-foreground"
                  >
                    {t("announcements.loadFailed")}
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
                    {t("announcements.empty")}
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

      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {editing ? t("announcements.edit") : t("announcements.create")}
            </DialogTitle>
          </DialogHeader>
          <div className="flex justify-end">
            <Button
              variant="secondary"
              size="sm"
              onClick={localizeSource}
              loading={localizeMutation.isPending}
            >
              <Sparkles />
              {t("announcements.localizeAction")}
            </Button>
          </div>
          <Tabs value={localeTab} onValueChange={setLocaleTab}>
            <TabsList className="w-full">
              {LOCALES.map((l) => (
                <TabsTrigger key={l} value={l} className="flex-1 text-xs">
                  {t(`locale.${l}`)}
                </TabsTrigger>
              ))}
            </TabsList>
            {LOCALES.map((l) => (
              <TabsContent key={l} value={l} className="space-y-4">
                <div className="space-y-2">
                  <Label>
                    {t("announcements.titleField")} ({t(`locale.${l}`)})
                  </Label>
                  <Input
                    value={form.title[l] || ""}
                    onChange={(e) =>
                      setForm({ ...form, title: { ...form.title, [l]: e.target.value } })
                    }
                    maxLength={80}
                  />
                </div>
                <div className="space-y-2">
                  <Label>
                    {t("announcements.content")} ({t(`locale.${l}`)})
                  </Label>
                  <Textarea
                    value={form.content[l] || ""}
                    onChange={(e) =>
                      setForm({ ...form, content: { ...form.content, [l]: e.target.value } })
                    }
                    maxLength={500}
                    rows={5}
                  />
                </div>
              </TabsContent>
            ))}
          </Tabs>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label>{t("announcements.level")}</Label>
              <Select
                value={form.level}
                onValueChange={(v: AnnouncementForm["level"]) => setForm({ ...form, level: v })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="info">{t("announcements.level.info")}</SelectItem>
                  <SelectItem value="warning">{t("announcements.level.warning")}</SelectItem>
                  <SelectItem value="critical">{t("announcements.level.error")}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>{t("common.status")}</Label>
              <Select
                value={form.status}
                onValueChange={(v: AnnouncementForm["status"]) => setForm({ ...form, status: v })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="draft">{t("announcements.status.draft")}</SelectItem>
                  <SelectItem value="published">{t("announcements.status.published")}</SelectItem>
                  <SelectItem value="archived">{t("announcements.status.archived")}</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setFormOpen(false)}>
              {t("common.cancel")}
            </Button>
            <Button onClick={submit} loading={createMutation.isPending || updateMutation.isPending}>
              {editing ? t("common.save") : t("common.create")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("announcements.deleteTitle")}</DialogTitle>
            <DialogDescription>{t("announcements.deleteDescription")}</DialogDescription>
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
              {t("common.delete")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
