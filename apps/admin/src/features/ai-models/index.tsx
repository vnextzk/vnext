import { Header } from "@/components/layout/header";
import { Main } from "@/components/layout/main";
import { ProfileDropdown } from "@/components/profile-dropdown";
import { ThemeSwitch } from "@/components/theme-switch";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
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
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  type AiModel,
  createAiModel,
  deleteAiModel,
  fetchAiModels,
  updateAiModel,
} from "@/lib/admin-api";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

const providerLabel: Record<string, string> = {
  openai: "OpenAI",
  anthropic: "Anthropic",
};

type FormData = {
  provider: "openai" | "anthropic";
  name: string;
  base_url: string;
  api_key: string;
  model: string;
  enabled: boolean;
};

const emptyForm: FormData = {
  provider: "openai",
  name: "",
  base_url: "",
  api_key: "",
  model: "",
  enabled: false,
};

export function AiModelsPage() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<AiModel | null>(null);
  const [form, setForm] = useState<FormData>(emptyForm);

  const { data, isLoading } = useQuery({
    queryKey: ["admin-ai-models"],
    queryFn: fetchAiModels,
  });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["admin-ai-models"] });

  const createMutation = useMutation({
    mutationFn: createAiModel,
    onSuccess: () => {
      toast.success(t("aiModels.toast.created"));
      invalidate();
      setFormOpen(false);
    },
    onError: () => toast.error(t("aiModels.toast.createFailed")),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: Partial<FormData> }) => updateAiModel(id, data),
    onSuccess: () => {
      toast.success(t("aiModels.toast.updated"));
      invalidate();
      setFormOpen(false);
      setEditing(null);
    },
    onError: () => toast.error(t("aiModels.toast.updateFailed")),
  });

  const deleteMutation = useMutation({
    mutationFn: deleteAiModel,
    onSuccess: () => {
      toast.success(t("aiModels.toast.deleted"));
      invalidate();
    },
    onError: () => toast.error(t("aiModels.toast.deleteFailed")),
  });

  const toggleMutation = useMutation({
    mutationFn: ({ id, enabled }: { id: string; enabled: boolean }) =>
      updateAiModel(id, { enabled }),
    onSuccess: () => {
      toast.success(t("aiModels.toast.toggled"));
      invalidate();
    },
    onError: () => toast.error(t("aiModels.toast.actionFailed")),
  });

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm);
    setFormOpen(true);
  };

  const openEdit = (m: AiModel) => {
    setEditing(m);
    setForm({
      provider: m.provider,
      name: m.name,
      base_url: m.baseUrl,
      api_key: "",
      model: m.model,
      enabled: m.enabled,
    });
    setFormOpen(true);
  };

  const submit = () => {
    if (
      !form.name.trim() ||
      !form.base_url.trim() ||
      (!editing && !form.api_key.trim()) ||
      !form.model.trim()
    ) {
      toast.error(t("aiModels.toast.formRequired"));
      return;
    }
    if (editing) {
      const data: Partial<FormData> = { ...form };
      if (!form.api_key.trim()) {
        data.api_key = undefined;
      }
      updateMutation.mutate({ id: editing.id, data });
    } else {
      createMutation.mutate(form);
    }
  };

  const models = data?.items || [];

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
          <h1 className="text-2xl font-bold tracking-tight">{t("aiModels.title")}</h1>
          <Button onClick={openCreate}>{t("aiModels.add")}</Button>
        </div>
        <div className="rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("aiModels.name")}</TableHead>
                <TableHead>{t("aiModels.provider")}</TableHead>
                <TableHead>{t("aiModels.model")}</TableHead>
                <TableHead>{t("common.status")}</TableHead>
                <TableHead>{t("common.actions")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={5} className="h-32 text-center">
                    {t("common.loading")}...
                  </TableCell>
                </TableRow>
              ) : models.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="h-32 text-center text-muted-foreground">
                    {t("aiModels.empty")}
                  </TableCell>
                </TableRow>
              ) : (
                models.map((m) => (
                  <TableRow key={m.id}>
                    <TableCell className="font-medium">{m.name}</TableCell>
                    <TableCell>
                      <Badge variant="secondary">{providerLabel[m.provider]}</Badge>
                    </TableCell>
                    <TableCell className="font-mono text-sm">{m.model}</TableCell>
                    <TableCell>
                      <Switch
                        checked={m.enabled}
                        onCheckedChange={(checked) =>
                          toggleMutation.mutate({ id: m.id, enabled: checked })
                        }
                      />
                    </TableCell>
                    <TableCell>
                      <div className="flex gap-2">
                        <Button variant="outline" size="sm" onClick={() => openEdit(m)}>
                          {t("common.edit")}
                        </Button>
                        <Button
                          variant="destructive"
                          size="sm"
                          onClick={() => deleteMutation.mutate(m.id)}
                        >
                          {t("common.delete")}
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </Main>

      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? t("aiModels.edit") : t("aiModels.add")}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>{t("aiModels.name")}</Label>
              <Input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder={t("aiModels.namePlaceholder")}
              />
            </div>
            <div className="space-y-2">
              <Label>{t("aiModels.providerType")}</Label>
              <Select
                value={form.provider}
                onValueChange={(v: "openai" | "anthropic") => setForm({ ...form, provider: v })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="openai">OpenAI Chat Completions</SelectItem>
                  <SelectItem value="anthropic">Anthropic Messages</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Base URL</Label>
              <Input
                value={form.base_url}
                onChange={(e) => setForm({ ...form, base_url: e.target.value })}
                placeholder="https://api.openai.com/v1"
              />
            </div>
            <div className="space-y-2">
              <Label>API Key</Label>
              <Input
                type="password"
                value={form.api_key}
                onChange={(e) => setForm({ ...form, api_key: e.target.value })}
                placeholder="sk-..."
              />
            </div>
            <div className="space-y-2">
              <Label>{t("aiModels.model")}</Label>
              <Input
                value={form.model}
                onChange={(e) => setForm({ ...form, model: e.target.value })}
                placeholder="gpt-4o"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setFormOpen(false)}>
              {t("common.cancel")}
            </Button>
            <Button onClick={submit} loading={createMutation.isPending || updateMutation.isPending}>
              {t("common.save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
