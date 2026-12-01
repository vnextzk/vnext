import { Header } from "@/components/layout/header";
import { Main } from "@/components/layout/main";
import { ProfileDropdown } from "@/components/profile-dropdown";
import { ThemeSwitch } from "@/components/theme-switch";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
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
  type AdminMessageTemplate,
  type LocalizedText,
  createMessageTemplate,
  deleteMessageTemplate,
  fetchMessageTemplates,
  localizeMessageTemplate,
  updateMessageTemplate,
  updateMessageTemplateStatus,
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

type TemplateForm = {
  name: string;
  type: "plan_change" | "project_delete";
  level: AdminMessageTemplate["level"];
  title_template: LocalizedText;
  content_template: LocalizedText;
  variables: string;
  status: AdminMessageTemplate["status"];
};

const emptyForm: TemplateForm = {
  name: "",
  type: "plan_change",
  level: "info",
  title_template: emptyLocalized(),
  content_template: emptyLocalized(),
  variables: "",
  status: "active",
};

const fixedVariables: Record<string, string> = {
  plan_change: "#username# #plan_name# #expires_at#",
  project_delete: "#project_name#",
};

function templateTypeLabelKey(type: string) {
  return type === "plan_change"
    ? "messageTemplates.type.planChange"
    : "messageTemplates.type.projectDelete";
}

function extractVariableNames(value: string) {
  return [...value.matchAll(/#([a-zA-Z0-9_]+)#/g)].map((match) => match[1]);
}

function firstIncompleteLocale(title: LocalizedText, content: LocalizedText) {
  return LOCALES.find((locale) => !title[locale]?.trim() || !content[locale]?.trim());
}

export function MessageTemplatesPage() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [typeFilter, setTypeFilter] = useState("all");
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<AdminMessageTemplate | null>(null);
  const [form, setForm] = useState<TemplateForm>(emptyForm);
  const [localeTab, setLocaleTab] = useState<string>("zh-CN");
  const [sourceTitle, setSourceTitle] = useState("");
  const [sourceContent, setSourceContent] = useState("");

  const { data, isLoading } = useQuery({
    queryKey: ["admin-message-templates", page, typeFilter],
    queryFn: () =>
      fetchMessageTemplates({
        page,
        page_size: 20,
        type: typeFilter === "all" ? undefined : typeFilter,
      }),
  });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["admin-message-templates"] });

  const createMutation = useMutation({
    mutationFn: createMessageTemplate,
    onSuccess: () => {
      toast.success(t("messageTemplates.toast.created"));
      invalidate();
      setFormOpen(false);
    },
    onError: handleServerError,
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: Parameters<typeof updateMessageTemplate>[1] }) =>
      updateMessageTemplate(id, data),
    onSuccess: () => {
      toast.success(t("messageTemplates.toast.updated"));
      invalidate();
      setFormOpen(false);
      setEditing(null);
    },
    onError: handleServerError,
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: AdminMessageTemplate["status"] }) =>
      updateMessageTemplateStatus(id, status),
    onSuccess: () => {
      toast.success(t("messageTemplates.toast.updated"));
      invalidate();
    },
    onError: handleServerError,
  });

  const deleteMutation = useMutation({
    mutationFn: deleteMessageTemplate,
    onSuccess: () => {
      toast.success(t("messageTemplates.toast.deleted"));
      invalidate();
    },
    onError: handleServerError,
  });

  const localizeMutation = useMutation({
    mutationFn: localizeMessageTemplate,
    onSuccess: (result) => {
      setForm((previous) => {
        const titleTemplate = { ...previous.title_template };
        const contentTemplate = { ...previous.content_template };
        for (const locale of LOCALES) {
          const item = result.items[locale];
          if (item) {
            titleTemplate[locale] = item.title_template;
            contentTemplate[locale] = item.content_template;
          }
        }
        return { ...previous, title_template: titleTemplate, content_template: contentTemplate };
      });
      toast.success(t("messageTemplates.toast.localized"));
    },
    onError: handleServerError,
  });

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm);
    setSourceTitle("");
    setSourceContent("");
    setLocaleTab("zh-CN");
    setFormOpen(true);
  };

  const openEdit = (tmpl: AdminMessageTemplate) => {
    setEditing(tmpl);
    setForm({
      name: tmpl.name,
      type: tmpl.type,
      level: tmpl.level,
      title_template: (typeof tmpl.titleTemplate === "string"
        ? emptyLocalized()
        : tmpl.titleTemplate) as LocalizedText,
      content_template: (typeof tmpl.contentTemplate === "string"
        ? emptyLocalized()
        : tmpl.contentTemplate) as LocalizedText,
      variables: (tmpl.variables ?? []).join(", "),
      status: tmpl.status,
    });
    setSourceTitle("");
    setSourceContent("");
    setLocaleTab("zh-CN");
    setFormOpen(true);
  };

  const submit = () => {
    if (!form.name.trim()) {
      toast.error(t("messageTemplates.toast.nameRequired"));
      return;
    }
    const incompleteLocale = firstIncompleteLocale(form.title_template, form.content_template);
    if (incompleteLocale) {
      toast.error(
        t("messageTemplates.toast.allLocalesRequired", { locale: t(`locale.${incompleteLocale}`) }),
      );
      setLocaleTab(incompleteLocale);
      return;
    }
    const payload = {
      name: form.name.trim(),
      type: form.type,
      level: form.level,
      title_template: form.title_template,
      content_template: form.content_template,
      status: form.status,
    };
    if (editing) {
      updateMutation.mutate({ id: editing.id, data: payload });
    } else {
      createMutation.mutate(payload);
    }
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

  const columns: ColumnDef<AdminMessageTemplate>[] = [
    { accessorKey: "name", header: t("messageTemplates.name") },
    { accessorKey: "code", header: t("messageTemplates.codeLabel") },
    {
      accessorKey: "type",
      header: t("messageTemplates.scenario"),
      cell: ({ row }) => (
        <Badge variant="secondary">{t(templateTypeLabelKey(row.original.type))}</Badge>
      ),
    },
    {
      accessorKey: "status",
      header: t("common.status"),
      cell: ({ row }) => (
        <Badge variant={row.original.status === "active" ? "default" : "secondary"}>
          {row.original.status === "active" ? t("common.enabled") : t("common.disabled")}
        </Badge>
      ),
    },
    {
      accessorKey: "updatedAt",
      header: t("settings.updatedAt"),
      cell: ({ row }) => new Date(row.original.updatedAt).toLocaleString(i18n.language),
    },
    {
      id: "actions",
      header: t("common.actions"),
      cell: ({ row }) => (
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => openEdit(row.original)}>
            {t("common.edit")}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              statusMutation.mutate({
                id: row.original.id,
                status: row.original.status === "active" ? "disabled" : "active",
              })
            }
          >
            {row.original.status === "active"
              ? t("messageTemplates.action.disable")
              : t("messageTemplates.action.enable")}
          </Button>
          <Button
            variant="destructive"
            size="sm"
            onClick={() => deleteMutation.mutate(row.original.id)}
          >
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
          <h1 className="text-2xl font-bold tracking-tight">{t("messageTemplates.title")}</h1>
          <Button onClick={openCreate}>
            <Plus />
            {t("messageTemplates.create")}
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
              <SelectItem value="plan_change">{t("messageTemplates.type.planChange")}</SelectItem>
              <SelectItem value="project_delete">
                {t("messageTemplates.type.projectDelete")}
              </SelectItem>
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
      </Main>

      <Sheet open={formOpen} onOpenChange={setFormOpen}>
        <SheetContent className="w-[96vw] max-w-[96vw] gap-0 p-0 sm:max-w-[1200px]">
          <SheetHeader className="border-b px-6 py-5">
            <SheetTitle className="text-xl">
              {editing ? t("messageTemplates.edit") : t("messageTemplates.create")}
            </SheetTitle>
            <SheetDescription>{t("messageTemplates.form.description")}</SheetDescription>
          </SheetHeader>

          <div className="flex-1 overflow-y-auto px-6 py-6">
            <section className="rounded-lg border bg-muted/20 p-4">
              <div className="grid gap-4 lg:grid-cols-[minmax(260px,1.5fr)_minmax(180px,1fr)_minmax(160px,0.8fr)]">
                <div className="space-y-1.5">
                  <Label className="text-xs text-muted-foreground">
                    {t("messageTemplates.name")}
                  </Label>
                  <Input
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder={t("messageTemplates.namePlaceholder")}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs text-muted-foreground">{t("messages.type")}</Label>
                  <Select
                    value={form.type}
                    onValueChange={(v) => {
                      const newType = v as TemplateForm["type"];
                      setForm({ ...form, type: newType, variables: fixedVariables[newType] || "" });
                    }}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="plan_change">
                        {t("messageTemplates.type.planChange")}
                      </SelectItem>
                      <SelectItem value="project_delete">
                        {t("messageTemplates.type.projectDelete")}
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs text-muted-foreground">{t("messages.level")}</Label>
                  <Select
                    value={form.level}
                    onValueChange={(v) => setForm({ ...form, level: v as TemplateForm["level"] })}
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

              <div className="mt-4 flex flex-wrap items-center gap-2 rounded-md border bg-background px-3 py-2">
                <span className="text-xs font-medium text-muted-foreground">
                  {t("messageTemplates.variables")}
                </span>
                {(fixedVariables[form.type] || "")
                  .split(" ")
                  .filter(Boolean)
                  .map((variable) => (
                    <code
                      key={variable}
                      className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground"
                    >
                      {variable}
                    </code>
                  ))}
              </div>
            </section>

            <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(320px,0.9fr)_minmax(0,1.35fr)]">
              <section className="rounded-lg border bg-muted/20 p-5">
                <div className="mb-4 flex items-start justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <Sparkles className="size-4 text-primary" />
                      <h3 className="text-sm font-semibold">
                        {t("messageTemplates.aiLocalization")}
                      </h3>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {t("messageTemplates.aiLocalizationDesc")}
                    </p>
                  </div>
                </div>
                <div className="space-y-4">
                  <div className="space-y-1.5">
                    <Label className="text-xs">{t("messageTemplates.titleTemplate")}</Label>
                    <Input
                      value={sourceTitle}
                      onChange={(e) => setSourceTitle(e.target.value)}
                      placeholder={t("messageTemplates.sourceTitlePlaceholder")}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">{t("messageTemplates.contentTemplate")}</Label>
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
                          {t("messageTemplates.titleTemplate")}
                        </Label>
                        <Input
                          value={form.title_template[l] || ""}
                          onChange={(e) =>
                            setForm({
                              ...form,
                              title_template: { ...form.title_template, [l]: e.target.value },
                            })
                          }
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-xs text-muted-foreground">
                          {t("messageTemplates.contentTemplate")}
                        </Label>
                        <Textarea
                          className="min-h-56 resize-y"
                          value={form.content_template[l] || ""}
                          onChange={(e) =>
                            setForm({
                              ...form,
                              content_template: { ...form.content_template, [l]: e.target.value },
                            })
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
            <Button variant="outline" onClick={() => setFormOpen(false)}>
              {t("common.cancel")}
            </Button>
            <Button
              onClick={submit}
              disabled={createMutation.isPending || updateMutation.isPending}
            >
              {t("common.save")}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </>
  );
}
