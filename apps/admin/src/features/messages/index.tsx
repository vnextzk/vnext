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
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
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
  type AdminMessage,
  type LocalizedText,
  deleteAdminMessage,
  fetchMessages,
  localizeMessageTemplate,
  sendAdminMessage,
} from "@/lib/admin-api";
import { handleServerError } from "@/lib/handle-server-error";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type ColumnDef, flexRender, getCoreRowModel, useReactTable } from "@tanstack/react-table";
import { Languages, Plus, Sparkles } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

const LOCALES = ["zh-CN", "en", "zh-TW", "ja", "ko"] as const;

function emptyLocalized(): LocalizedText {
  const obj: LocalizedText = {};
  for (const l of LOCALES) obj[l] = "";
  return obj;
}

function readLocalized(value: unknown, language: string): string {
  if (!value) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (Array.isArray(value)) {
    return value.map((item) => readLocalized(item, language)).find((item) => item.trim()) ?? "";
  }
  if (typeof value !== "object") return "";
  const normalized = language.startsWith("zh-TW")
    ? "zh-TW"
    : language.startsWith("en")
      ? "en"
      : language.startsWith("ja")
        ? "ja"
        : language.startsWith("ko")
          ? "ko"
          : "zh-CN";
  const record = value as Record<string, unknown>;
  const candidates = [record[normalized], record["zh-CN"], record.en, ...Object.values(record)];
  for (const candidate of candidates) {
    const text = readLocalized(candidate, language);
    if (text.trim()) return text;
  }
  return "";
}

function normalizeLocalized(value: LocalizedText | string | undefined): LocalizedText {
  if (!value) return emptyLocalized();
  if (typeof value === "string") {
    return { ...emptyLocalized(), "zh-CN": value };
  }
  return Object.fromEntries(
    LOCALES.map((locale) => [locale, readLocalized(value[locale], locale)]),
  ) as LocalizedText;
}

function extractVariableNames(value: string) {
  return [...value.matchAll(/#([a-zA-Z0-9_]+)#/g)].map((match) => match[1]);
}

function firstIncompleteLocale(title: LocalizedText, content: LocalizedText) {
  return LOCALES.find((locale) => !title[locale]?.trim() || !content[locale]?.trim());
}

export function MessagesAdminPage() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [typeFilter, setTypeFilter] = useState("all");
  const [sendOpen, setSendOpen] = useState(false);
  const [detailTarget, setDetailTarget] = useState<AdminMessage | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AdminMessage | null>(null);
  const [form, setForm] = useState({
    target_type: "all" as AdminMessage["targetType"],
    user_ids: "",
    title: emptyLocalized(),
    content: emptyLocalized(),
    type: "admin" as AdminMessage["type"],
    level: "info" as AdminMessage["level"],
  });
  const [localeTab, setLocaleTab] = useState<string>("zh-CN");
  const [sourceTitle, setSourceTitle] = useState("");
  const [sourceContent, setSourceContent] = useState("");
  const isViewMode = detailTarget !== null;

  const { data, isLoading } = useQuery({
    queryKey: ["admin-messages", page, typeFilter],
    queryFn: () =>
      fetchMessages({
        page,
        page_size: 20,
        type: typeFilter === "all" ? undefined : typeFilter,
      }),
  });

  const sendMutation = useMutation({
    mutationFn: sendAdminMessage,
    onSuccess: () => {
      toast.success(t("messages.toast.sent"));
      queryClient.invalidateQueries({ queryKey: ["admin-messages"] });
      setSendOpen(false);
      setForm({
        target_type: "all",
        user_ids: "",
        title: emptyLocalized(),
        content: emptyLocalized(),
        type: "admin",
        level: "info",
      });
      setSourceTitle("");
      setSourceContent("");
    },
    onError: handleServerError,
  });

  const deleteMutation = useMutation({
    mutationFn: deleteAdminMessage,
    onSuccess: () => {
      toast.success(t("messages.toast.deleted"));
      queryClient.invalidateQueries({ queryKey: ["admin-messages"] });
      setDeleteTarget(null);
    },
    onError: handleServerError,
  });

  const localizeMutation = useMutation({
    mutationFn: localizeMessageTemplate,
    onSuccess: (result) => {
      setForm((previous) => {
        const title = { ...previous.title };
        const content = { ...previous.content };
        for (const locale of LOCALES) {
          const item = result.items[locale];
          if (item) {
            title[locale] = item.title_template;
            content[locale] = item.content_template;
          }
        }
        return { ...previous, title, content };
      });
      toast.success(t("messageTemplates.toast.localized"));
    },
    onError: handleServerError,
  });

  const submit = () => {
    const userIds = form.user_ids
      .split(/[,\s]+/)
      .map((item) => item.trim())
      .filter(Boolean);
    if (form.target_type === "user" && userIds.length === 0) {
      toast.error(t("messages.toast.recipientRequired"));
      return;
    }
    const incompleteLocale = firstIncompleteLocale(form.title, form.content);
    if (incompleteLocale) {
      toast.error(
        t("messages.toast.allLocalesRequired", { locale: t(`locale.${incompleteLocale}`) }),
      );
      setLocaleTab(incompleteLocale);
      return;
    }
    sendMutation.mutate({
      target_type: form.target_type,
      user_ids: userIds,
      title: form.title,
      content: form.content,
      type: form.type,
      level: form.level,
    });
  };

  const localizeSource = () => {
    const title = sourceTitle.trim();
    const content = sourceContent.trim();
    if (!title || !content) {
      toast.error(t("messageTemplates.toast.sourceRequired"));
      return;
    }
    localizeMutation.mutate({
      source_title: title,
      source_content: content,
      target_locales: [...LOCALES],
      variables: extractVariableNames(`${title}\n${content}`),
    });
  };

  const resetForm = () => {
    setForm({
      target_type: "all",
      user_ids: "",
      title: emptyLocalized(),
      content: emptyLocalized(),
      type: "admin",
      level: "info",
    });
    setSourceTitle("");
    setSourceContent("");
    setLocaleTab("zh-CN");
  };

  const openCreate = () => {
    setDetailTarget(null);
    resetForm();
    setSendOpen(true);
  };

  const openView = (message: AdminMessage) => {
    setDetailTarget(message);
    setLocaleTab("zh-CN");
    setSendOpen(true);
  };

  const closeDrawer = () => {
    setSendOpen(false);
    setDetailTarget(null);
  };

  const columns: ColumnDef<AdminMessage>[] = [
    {
      accessorKey: "title",
      header: t("messages.titleField"),
      cell: ({ row }) => (
        <button
          type="button"
          className="max-w-[260px] truncate text-left font-medium text-blue-600 hover:underline dark:text-blue-400"
          onClick={() => openView(row.original)}
          title={readLocalized(row.original.title, i18n.language)}
        >
          {readLocalized(row.original.title, i18n.language)}
        </button>
      ),
    },
    {
      accessorKey: "content",
      header: t("messages.content"),
      cell: ({ row }) => (
        <span
          className="block max-w-[300px] truncate text-muted-foreground"
          title={readLocalized(row.original.content, i18n.language)}
        >
          {readLocalized(row.original.content, i18n.language)}
        </span>
      ),
    },
    {
      accessorKey: "type",
      header: t("messages.type"),
      cell: ({ row }) => (
        <Badge variant="secondary">{t(`messages.type.${row.original.type}`)}</Badge>
      ),
    },
    {
      accessorKey: "level",
      header: t("messages.level"),
      cell: ({ row }) => (
        <Badge variant={row.original.level === "warning" ? "destructive" : "outline"}>
          {t(`messages.level.${row.original.level}`)}
        </Badge>
      ),
    },
    {
      accessorKey: "targetType",
      header: t("messages.targetType"),
      cell: ({ row }) => (
        <Badge variant="outline" className="gap-1.5 font-normal">
          <span
            className={
              row.original.targetType === "all"
                ? "h-1.5 w-1.5 rounded-full bg-sky-500"
                : "h-1.5 w-1.5 rounded-full bg-emerald-500"
            }
          />
          {row.original.targetType === "all"
            ? t("messages.targetType.platform")
            : t("messages.targetType.userLevel")}
        </Badge>
      ),
    },
    {
      accessorKey: "recipientCount",
      header: t("messages.readProgress"),
      cell: ({ row }) =>
        row.original.targetType === "all"
          ? `${row.original.readCount ?? 0}/${t("messages.allPlatform")}`
          : `${row.original.readCount ?? 0}/${row.original.recipientCount}`,
    },
    {
      accessorKey: "sentAt",
      header: t("messages.sentAt"),
      cell: ({ row }) =>
        row.original.sentAt ? new Date(row.original.sentAt).toLocaleString(i18n.language) : "-",
    },
    {
      accessorKey: "status",
      header: t("messages.sendStatus"),
      cell: ({ row }) => (
        <Badge variant={row.original.status === "deleted" ? "secondary" : "outline"}>
          {t(`messages.status.${row.original.status}`)}
        </Badge>
      ),
    },
    {
      id: "actions",
      header: t("common.actions"),
      cell: ({ row }) => (
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => openView(row.original)}>
            {t("common.view")}
          </Button>
          {row.original.status !== "deleted" && (
            <Button variant="outline" size="sm" onClick={() => setDeleteTarget(row.original)}>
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
  const drawerTitleValues = isViewMode ? normalizeLocalized(detailTarget.title) : form.title;
  const drawerContentValues = isViewMode ? normalizeLocalized(detailTarget.content) : form.content;
  const drawerTargetType = isViewMode ? detailTarget.targetType : form.target_type;
  const drawerType = isViewMode ? detailTarget.type : form.type;
  const drawerLevel = isViewMode ? detailTarget.level : form.level;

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
          <h1 className="text-2xl font-bold tracking-tight">{t("messages.title")}</h1>
          <Button onClick={openCreate}>
            <Plus />
            {t("messages.send")}
          </Button>
        </div>
        <div className="mb-4">
          <Select
            value={typeFilter}
            onValueChange={(v) => {
              setTypeFilter(v);
              setPage(1);
            }}
          >
            <SelectTrigger className="w-36">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("table.filter.all")}</SelectItem>
              <SelectItem value="admin">{t("messages.type.admin")}</SelectItem>
              <SelectItem value="system">{t("messages.type.system")}</SelectItem>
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

      <Sheet
        open={sendOpen}
        onOpenChange={(open) => {
          if (!open) closeDrawer();
          else setSendOpen(true);
        }}
      >
        <SheetContent className="w-[96vw] max-w-[96vw] gap-0 p-0 sm:max-w-[1100px]">
          <SheetHeader className="border-b px-6 py-5">
            <SheetTitle className="text-xl">
              {isViewMode ? t("messages.view") : t("messages.send")}
            </SheetTitle>
            <SheetDescription>
              {isViewMode ? t("messages.viewDescription") : t("messages.sendDescription")}
            </SheetDescription>
          </SheetHeader>

          <div className="flex-1 overflow-y-auto px-6 py-6">
            <section className="rounded-lg border bg-muted/20 p-4">
              <div className="grid gap-4 lg:grid-cols-[minmax(180px,0.9fr)_minmax(180px,0.9fr)_minmax(160px,0.7fr)]">
                <div className="space-y-1.5">
                  <Label className="text-xs text-muted-foreground">
                    {t("messages.targetType")}
                  </Label>
                  <Select
                    value={drawerTargetType}
                    disabled={isViewMode}
                    onValueChange={(v) =>
                      setForm((prev) => ({
                        ...prev,
                        target_type: v as AdminMessage["targetType"],
                      }))
                    }
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">{t("messages.targetType.platform")}</SelectItem>
                      <SelectItem value="user">{t("messages.targetType.userLevel")}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs text-muted-foreground">{t("messages.type")}</Label>
                  <Select
                    value={drawerType}
                    disabled={isViewMode}
                    onValueChange={(v) =>
                      setForm((prev) => ({ ...prev, type: v as AdminMessage["type"] }))
                    }
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="admin">{t("messages.type.admin")}</SelectItem>
                      <SelectItem value="system">{t("messages.type.system")}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs text-muted-foreground">{t("messages.level")}</Label>
                  <Select
                    value={drawerLevel}
                    disabled={isViewMode}
                    onValueChange={(v) =>
                      setForm((prev) => ({ ...prev, level: v as AdminMessage["level"] }))
                    }
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="info">{t("messages.level.info")}</SelectItem>
                      <SelectItem value="warning">{t("messages.level.warning")}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              {!isViewMode && form.target_type === "user" && (
                <div className="mt-4 space-y-1.5">
                  <Label className="text-xs text-muted-foreground">
                    {t("messages.recipientUserIds")}
                  </Label>
                  <Input
                    value={form.user_ids}
                    onChange={(e) => setForm((prev) => ({ ...prev, user_ids: e.target.value }))}
                    placeholder={t("messages.recipientPlaceholder")}
                  />
                </div>
              )}
              {isViewMode && (
                <div className="mt-4 grid gap-4 text-sm md:grid-cols-3">
                  <div>
                    <div className="text-xs text-muted-foreground">
                      {t("messages.readProgress")}
                    </div>
                    <div className="mt-1 font-medium">
                      {detailTarget.targetType === "all"
                        ? `${detailTarget.readCount ?? 0}/${t("messages.allPlatform")}`
                        : `${detailTarget.readCount ?? 0}/${detailTarget.recipientCount}`}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-muted-foreground">{t("messages.sentAt")}</div>
                    <div className="mt-1 font-medium">
                      {detailTarget.sentAt
                        ? new Date(detailTarget.sentAt).toLocaleString(i18n.language)
                        : "-"}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-muted-foreground">{t("messages.sendStatus")}</div>
                    <div className="mt-1">
                      <Badge variant={detailTarget.status === "deleted" ? "secondary" : "outline"}>
                        {t(`messages.status.${detailTarget.status}`)}
                      </Badge>
                    </div>
                  </div>
                  <div className="md:col-span-3">
                    <div className="text-xs text-muted-foreground">{t("messages.messageId")}</div>
                    <div className="mt-1 font-mono text-xs">{detailTarget.id}</div>
                  </div>
                </div>
              )}
            </section>

            <div
              className={
                isViewMode
                  ? "mt-6"
                  : "mt-6 grid gap-6 xl:grid-cols-[minmax(320px,0.9fr)_minmax(0,1.35fr)]"
              }
            >
              {!isViewMode && (
                <section className="rounded-lg border bg-muted/20 p-5">
                  <div className="mb-4 flex items-center gap-2">
                    <Sparkles className="size-4 text-primary" />
                    <h3 className="text-sm font-semibold">
                      {t("messageTemplates.aiLocalization")}
                    </h3>
                  </div>
                  <div className="space-y-4">
                    <div className="space-y-1.5">
                      <Label className="text-xs">{t("messages.titleField")}</Label>
                      <Input
                        value={sourceTitle}
                        onChange={(e) => setSourceTitle(e.target.value)}
                        placeholder={t("messageTemplates.sourceTitlePlaceholder")}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">{t("messages.content")}</Label>
                      <Textarea
                        className="min-h-40 resize-y"
                        value={sourceContent}
                        onChange={(e) => setSourceContent(e.target.value)}
                        placeholder={t("messageTemplates.sourceContentPlaceholder")}
                      />
                    </div>
                    <Button
                      variant="secondary"
                      size="sm"
                      className="w-full sm:w-auto"
                      loading={localizeMutation.isPending}
                      onClick={localizeSource}
                    >
                      <Sparkles />
                      {t("messageTemplates.localizeAction")}
                    </Button>
                  </div>
                </section>
              )}

              <section className="rounded-lg border p-5">
                <div className="mb-4 flex items-center gap-2">
                  <Languages className="size-4 text-primary" />
                  <h3 className="text-sm font-semibold">
                    {t("messageTemplates.manualLocalization")}
                  </h3>
                </div>
                <Tabs value={localeTab} onValueChange={setLocaleTab}>
                  <TabsList className="grid h-auto w-full grid-cols-2 gap-1 sm:grid-cols-3 lg:grid-cols-5">
                    {LOCALES.map((l) => (
                      <TabsTrigger key={l} value={l} className="min-h-8 text-xs">
                        {t(`locale.${l}`)}
                      </TabsTrigger>
                    ))}
                  </TabsList>
                  {LOCALES.map((l) => (
                    <TabsContent key={l} value={l} className="space-y-4 pt-4">
                      <div className="space-y-1.5">
                        <Label className="text-xs text-muted-foreground">
                          {t("messages.titleField")} ({t(`locale.${l}`)})
                        </Label>
                        <Input
                          value={drawerTitleValues[l] || ""}
                          readOnly={isViewMode}
                          onChange={(e) =>
                            !isViewMode &&
                            setForm((prev) => ({
                              ...prev,
                              title: { ...prev.title, [l]: e.target.value },
                            }))
                          }
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-xs text-muted-foreground">
                          {t("messages.content")} ({t(`locale.${l}`)})
                        </Label>
                        <Textarea
                          className="min-h-64 resize-y"
                          value={drawerContentValues[l] || ""}
                          readOnly={isViewMode}
                          onChange={(e) =>
                            !isViewMode &&
                            setForm((prev) => ({
                              ...prev,
                              content: { ...prev.content, [l]: e.target.value },
                            }))
                          }
                        />
                      </div>
                    </TabsContent>
                  ))}
                </Tabs>
              </section>
            </div>
          </div>

          <SheetFooter className="flex-row justify-end border-t px-6 py-4">
            <Button variant="outline" onClick={closeDrawer}>
              {isViewMode ? t("common.close") : t("common.cancel")}
            </Button>
            {!isViewMode && (
              <Button onClick={submit} loading={sendMutation.isPending}>
                {t("common.send")}
              </Button>
            )}
          </SheetFooter>
        </SheetContent>
      </Sheet>

      <Dialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("common.delete")}</DialogTitle>
            <DialogDescription>
              {t("messages.deleteConfirm", {
                title: readLocalized(deleteTarget?.title, i18n.language),
              })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteTarget(null)}>
              {t("common.cancel")}
            </Button>
            <Button
              variant="outline"
              onClick={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
              loading={deleteMutation.isPending}
            >
              {t("messages.confirmDelete")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
