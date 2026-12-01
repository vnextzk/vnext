import {
  AlertOctagon,
  Check,
  Clipboard,
  Copy,
  ExternalLink,
  FileArchive,
  Package,
  Terminal,
  Upload,
  X,
} from "lucide-react";
import { type DragEvent, useEffect, useRef, useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { apiDel, apiGet, apiPatch, apiPost } from "../lib/api.js";
import { useAuth } from "../lib/auth.js";
import { formatBytes } from "../lib/format.js";

/* ---------- SHA-256 ---------- */

async function computeSHA256(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const hash = await crypto.subtle.digest("SHA-256", buffer);
  return Array.from(new Uint8Array(hash))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/* ---------- Types ---------- */

type Phase = "form" | "uploading" | "processing" | "success" | "failed";
type DeployMode = "cli" | "upload";
type ArtifactMode = "file" | "html";

type PlanInfo = {
  code: string;
  name: string;
  upload_max_bytes: number;
};

const FINAL_FAILURE_STATUSES = new Set([
  "failed",
  "route_check_failed",
  "deploy_failed",
  "validation_failed",
]);

function isFinalFailure(status: string) {
  return FINAL_FAILURE_STATUSES.has(status);
}

function artifactTypeForFile(file: File): "zip" | "html" | null {
  const name = file.name.toLowerCase();
  if (name.endsWith(".zip")) return "zip";
  if (name.endsWith(".html")) return "html";
  return null;
}

function createHtmlFile(html: string) {
  return new File([html], "source.html", { type: "text/html;charset=utf-8" });
}

function looksLikeHtml(value: string) {
  return /<!doctype\s+html|<html[\s>]/i.test(value);
}

const PROCESSING_GRID_LINES = Array.from({ length: 40 }, (_, i) => ({
  key: `grid-${i}`,
  x: i * 10,
}));

const PROCESSING_DOTS = Array.from({ length: 14 }, (_, i) => ({
  key: `dot-${i}`,
  cx: 20 + i * 28,
  cy: 32 + Math.sin(i) * 12,
  delay: `${i * 0.1}s`,
}));

const agentInstructionKey = "deployDialog.agentInstruction";

function CliDeployPanel() {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  const [copiedFull, setCopiedFull] = useState(false);

  const copyInstruction = async () => {
    await navigator.clipboard.writeText(t(agentInstructionKey));
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  const copyFullSkill = async () => {
    const response = await fetch("/skill.md");
    const text = await response.text();
    await navigator.clipboard.writeText(text);
    setCopiedFull(true);
    window.setTimeout(() => setCopiedFull(false), 1600);
  };

  return (
    <div className="space-y-4">
      <section className="rounded-xl border border-plasma/35 bg-plasma/[0.045] p-4">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg tactile text-plasma">
            <Terminal className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="text-base font-medium tracking-tight text-foreground/90">
              <Trans
                i18nKey="deployDialog.agentTitle"
                components={{
                  agent: <span className="font-mono text-[14px] text-plasma" />,
                }}
              />
            </h3>
            <p className="mt-1.5 text-sm leading-6 text-muted-foreground">
              {t("deployDialog.agentDesc")}
            </p>
          </div>
        </div>

        <pre className="mt-4 whitespace-pre-wrap break-words rounded-lg border border-border bg-background/70 p-3 font-mono text-[12px] leading-6 text-foreground/80">
          {t(agentInstructionKey)}
        </pre>

        <div className="mt-4 grid gap-2 sm:grid-cols-[1fr_auto]">
          <button
            type="button"
            onClick={copyInstruction}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-plasma px-4 text-sm font-medium text-white shadow-[inset_0_1px_0_0_rgb(255_255_255/0.18)] transition-all hover:brightness-110 active:brightness-95"
          >
            {copied ? <Check className="h-4 w-4" /> : <Clipboard className="h-4 w-4" />}
            {copied ? t("common.copied") : t("launcher.copyToAgent")}
          </button>
          <button
            type="button"
            onClick={copyFullSkill}
            className="inline-flex h-10 items-center justify-center rounded-lg border border-border bg-background/70 px-4 font-mono text-[12px] text-foreground transition hover:border-border-strong"
          >
            {copiedFull ? t("common.copied") : t("launcher.copySkillMd")}
          </button>
        </div>
      </section>

      <div className="grid gap-2 sm:grid-cols-3">
        {[
          ["01", t("deployDialog.step1Title"), t("deployDialog.step1Desc")],
          ["02", t("deployDialog.step2Title"), t("deployDialog.step2Desc")],
          ["03", t("deployDialog.step3Title"), t("deployDialog.step3Desc")],
        ].map(([step, title, desc]) => (
          <div key={step} className="rounded-lg border border-border bg-background/40 p-3">
            <div className="font-mono text-[10px] text-plasma">{step}</div>
            <div className="mt-1 text-sm font-medium text-foreground">{title}</div>
            <div className="mt-1 text-[12px] leading-5 text-muted-foreground">{desc}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------- Dropzone ---------- */

function DropzoneArea({
  fileName,
  onPickFile,
  onDropFile,
  onClear,
  onDeploy,
  deploying,
  fileError,
}: {
  fileName: string;
  onPickFile: () => void;
  onDropFile: (file: File) => void;
  onClear: () => void;
  onDeploy: () => void;
  deploying: boolean;
  fileError?: string;
}) {
  const { t } = useTranslation();
  const [isDragging, setIsDragging] = useState(false);

  const handleDragOver = (event: DragEvent<HTMLElement>) => {
    if (deploying) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    setIsDragging(true);
  };

  const handleDragLeave = (event: DragEvent<HTMLElement>) => {
    const relatedTarget = event.relatedTarget;
    if (relatedTarget instanceof Node && event.currentTarget.contains(relatedTarget)) return;
    setIsDragging(false);
  };

  const handleDrop = (event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    setIsDragging(false);
    if (deploying) return;
    const droppedFile = event.dataTransfer.files?.[0];
    if (droppedFile) {
      onDropFile(droppedFile);
    }
  };

  if (!fileName) {
    return (
      <button
        type="button"
        onClick={onPickFile}
        onDragOver={handleDragOver}
        onDragEnter={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={`group relative flex w-full flex-col items-center justify-center gap-3 rounded-xl border border-dashed bg-background/40 px-6 py-8 text-center transition-all hover:border-plasma/50 hover:bg-plasma/[0.02] ${
          isDragging
            ? "border-plasma bg-plasma/[0.06] shadow-[0_0_0_3px_rgba(107,92,255,0.12)]"
            : "border-border"
        }`}
      >
        <div className="relative flex h-12 w-12 items-center justify-center rounded-xl border border-border bg-card tactile-inset">
          <Package className="h-5 w-5 text-muted-foreground transition-colors group-hover:text-plasma" />
          <span className="absolute -bottom-1 -right-1 h-3 w-3 rounded-full border border-background bg-plasma shadow-[0_0_12px_-2px_var(--plasma)]" />
        </div>
        <p className="text-sm font-medium text-foreground">{t("deployDialog.dropzoneHint")}</p>
        <div className="max-w-md space-y-1 text-left text-[11px] leading-relaxed text-muted-foreground">
          <p>{t("deployDialog.staticOnly")}</p>
          <p>{t("deployDialog.zipIndexHint")}</p>
        </div>
      </button>
    );
  }

  return (
    <div
      onDragOver={handleDragOver}
      onDragEnter={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={`rounded-xl border bg-background/40 p-4 transition-all ${
        isDragging
          ? "border-plasma bg-plasma/[0.04] shadow-[0_0_0_3px_rgba(107,92,255,0.12)]"
          : "border-border"
      }`}
    >
      <div className="flex items-center gap-4 rounded-lg border border-border bg-card p-4 tactile-inset">
        <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-plasma/10 text-plasma">
          <FileArchive className="h-6 w-6" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-foreground">{fileName}</p>
        </div>
        <button
          type="button"
          onClick={onClear}
          disabled={deploying}
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-border text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground disabled:opacity-50"
          aria-label={t("deployDialog.removeFile")}
        >
          <X className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={onDeploy}
          disabled={deploying || Boolean(fileError)}
          className="inline-flex h-9 items-center justify-center rounded-lg bg-plasma px-4 text-sm font-medium text-white shadow-[inset_0_1px_0_0_rgb(255_255_255/0.18)] transition-all duration-[220ms] ease-[cubic-bezier(0.16,1,0.3,1)] hover:-translate-y-[1px] hover:shadow-[inset_0_1px_0_0_rgb(255_255_255/0.18),0_14px_36px_-8px_rgba(0,0,0,0.45)] active:translate-y-0 active:scale-[.985] disabled:opacity-50 disabled:translate-y-0"
        >
          {deploying ? t("deployDialog.deploying") : t("deployDialog.startDeploy")}
        </button>
      </div>
    </div>
  );
}

/* ---------- Upload Progress ---------- */

function UploadingStatus({ progress }: { progress: number }) {
  const { t } = useTranslation();
  return (
    <div className="rounded-xl border border-border bg-background/40 p-6">
      <div className="mb-3 flex items-baseline justify-between">
        <span className="font-mono text-xs uppercase tracking-wider text-muted-foreground">
          UPLOAD_STREAM
        </span>
        <span className="font-mono text-sm text-foreground">
          {t("deployDialog.uploadProgress", { progress })}
        </span>
      </div>
      <div className="relative h-1.5 overflow-hidden rounded-full bg-muted">
        <div
          className="absolute inset-y-0 left-0 rounded-full bg-plasma transition-[width] duration-300"
          style={{
            width: `${progress}%`,
            boxShadow: "0 0 12px 1px var(--plasma), 0 0 24px var(--plasma)",
          }}
        />
      </div>
      <p className="mt-3 font-mono text-[11px] text-muted-foreground">
        {t("deployDialog.uploadingTo")}
      </p>
    </div>
  );
}

/* ---------- Processing ---------- */

function ProcessingStatus() {
  const { t } = useTranslation();
  return (
    <div className="rounded-xl border border-border bg-background/40 p-6">
      <div className="mb-3 flex items-baseline justify-between">
        <span className="font-mono text-xs uppercase tracking-wider text-muted-foreground">
          EDGE_DISTRIBUTION
        </span>
        <span className="font-mono text-sm text-foreground">{t("deployDialog.processing")}</span>
      </div>
      <div className="relative h-16 overflow-hidden rounded-lg border border-border bg-card">
        <svg
          aria-hidden="true"
          className="absolute inset-0 h-full w-full"
          viewBox="0 0 400 64"
          preserveAspectRatio="none"
        >
          {PROCESSING_GRID_LINES.map((line) => (
            <line
              key={line.key}
              x1={line.x}
              y1={0}
              x2={line.x}
              y2={64}
              stroke="var(--border)"
              strokeWidth={0.5}
            />
          ))}
          {PROCESSING_DOTS.map((dot) => (
            <circle
              key={dot.key}
              cx={dot.cx}
              cy={dot.cy}
              r={2}
              fill="var(--plasma)"
              style={{
                animation: "pulse 1.5s ease-in-out infinite",
                animationDelay: dot.delay,
              }}
            />
          ))}
          <line
            x1={0}
            y1={32}
            x2={400}
            y2={32}
            stroke="var(--plasma)"
            strokeWidth={0.5}
            strokeDasharray="4 4"
            opacity={0.5}
          />
        </svg>
      </div>
      <p className="mt-3 font-mono text-[11px] text-muted-foreground">
        {t("deployDialog.distributing")}
      </p>
    </div>
  );
}

/* ---------- Success ---------- */

function SuccessStatus({
  url,
  projectId,
  deploymentId,
  onClose,
}: {
  url: string;
  projectId: string;
  deploymentId: string;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  return (
    <div className="space-y-3">
      <div className="overflow-hidden rounded-xl border border-border bg-card tactile-elevated">
        <div className="flex items-center gap-3 border-b border-border bg-background/40 px-5 py-4">
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-live text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.25)]">
            <Check className="h-4 w-4" strokeWidth={3} />
          </div>
          <div>
            <p className="text-sm font-semibold text-foreground">
              {t("deployDialog.deployComplete")}
            </p>
            <p className="font-mono text-[11px] text-muted-foreground">
              {t("deployDialog.edgeNodes")}
            </p>
          </div>
        </div>
        <div className="space-y-4 p-5">
          <div className="flex items-center gap-2 rounded-lg border border-border bg-background/60 p-1 pl-3 tactile-inset">
            <span className="flex-1 truncate font-mono text-sm text-foreground">{url}</span>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(url);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-medium text-foreground transition-colors hover:bg-accent"
            >
              {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
              {copied ? t("deployDialog.toast.copied") : t("deployDialog.toast.copy")}
            </button>
          </div>
          <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs">
            <a
              href={url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 text-plasma hover:underline"
            >
              {t("deployDialog.openSite")} <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </div>
      </div>
      <button
        type="button"
        onClick={onClose}
        className="inline-flex w-full h-10 items-center justify-center rounded-lg bg-foreground px-4 text-sm font-medium tracking-tight text-background shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_10px_30px_-10px_rgba(0,0,0,0.45)] transition-all duration-[220ms] ease-[cubic-bezier(0.16,1,0.3,1)] hover:-translate-y-[1px] hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_14px_40px_-8px_rgba(0,0,0,0.55)] active:translate-y-0 active:scale-[.985]"
      >
        {t("common.close")}
      </button>
    </div>
  );
}

/* ---------- Failed ---------- */

function FailedStatus({ message, onClose }: { message: string; onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="space-y-3">
      <div className="overflow-hidden rounded-xl border border-destructive/40 bg-background/40">
        <div className="flex items-center justify-between border-b border-destructive/30 bg-destructive/10 px-4 py-2.5">
          <div className="flex items-center gap-2 text-destructive">
            <AlertOctagon className="h-4 w-4" />
            <span className="text-xs font-semibold uppercase tracking-wider">
              {t("deployDialog.deployFailed")}
            </span>
          </div>
        </div>
        <div className="p-4 text-[13px] text-foreground">
          <p className="leading-relaxed">{message}</p>
        </div>
      </div>
      <button
        type="button"
        onClick={onClose}
        className="inline-flex w-full h-10 items-center justify-center rounded-lg bg-foreground px-4 text-sm font-medium tracking-tight text-background shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_10px_30px_-10px_rgba(0,0,0,0.45)] transition-all duration-[220ms] ease-[cubic-bezier(0.16,1,0.3,1)] hover:-translate-y-[1px] hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_14px_40px_-8px_rgba(0,0,0,0.55)] active:translate-y-0 active:scale-[.985]"
      >
        {t("common.close")}
      </button>
    </div>
  );
}

/* ---------- Dialog ---------- */

export function DeployDialog({
  open,
  onClose,
  onDeployed,
  initialProjectId,
  initialName,
}: {
  open: boolean;
  onClose: () => void;
  onDeployed?: () => void;
  initialProjectId?: string;
  initialName?: string;
}) {
  const { user } = useAuth();
  const { t } = useTranslation();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pollingRef = useRef(false);

  const [phase, setPhase] = useState<Phase>("form");
  const [deployMode, setDeployMode] = useState<DeployMode>("upload");
  const [name, setName] = useState(initialName ?? "");
  const [artifactMode, setArtifactMode] = useState<ArtifactMode>("file");
  const [file, setFile] = useState<File | null>(null);
  const [htmlCode, setHtmlCode] = useState("");
  const [plans, setPlans] = useState<PlanInfo[]>([]);
  const [projectId, setProjectId] = useState(initialProjectId ?? "");
  const [deploymentId, setDeploymentId] = useState("");
  const [deployUrl, setDeployUrl] = useState("");
  const [deployError, setDeployError] = useState("");
  const [uploadProgress, setUploadProgress] = useState(0);

  const isBusy = phase === "uploading" || phase === "processing";
  const activePlan =
    plans.find((plan) => plan.code === (user?.plan ?? "free")) ??
    plans.find((plan) => plan.code === "free") ??
    null;
  const uploadMaxBytes = activePlan?.upload_max_bytes ?? null;
  const pastedHtmlFile =
    artifactMode === "html" && htmlCode.trim() ? createHtmlFile(htmlCode) : null;
  const deploymentFile = artifactMode === "html" ? pastedHtmlFile : file;
  const fileSizeError =
    deploymentFile && uploadMaxBytes !== null && deploymentFile.size > uploadMaxBytes
      ? t("deployDialog.error.sizeExceeded", {
          plan: activePlan?.name ?? user?.plan ?? t("deployDialog.defaultPlan"),
          max: formatBytes(uploadMaxBytes),
          size: formatBytes(deploymentFile.size),
        })
      : "";
  const fileTypeError =
    artifactMode === "file" && file && !artifactTypeForFile(file)
      ? t("deployDialog.error.invalidType")
      : "";
  const htmlCodeError =
    artifactMode === "html" && htmlCode.trim() && !looksLikeHtml(htmlCode)
      ? t("deployDialog.error.invalidHtml")
      : "";
  const nameError = name.trim() ? "" : t("deployDialog.error.nameRequired");
  const artifactError = nameError || fileSizeError || fileTypeError || htmlCodeError;
  const visibleArtifactError =
    deploymentFile || (artifactMode === "html" && htmlCode.trim()) ? artifactError : "";

  useEffect(() => {
    if (!open || plans.length > 0) {
      return;
    }
    apiGet<{ items: PlanInfo[] }>("/api/plans")
      .then((data) => setPlans(data.items))
      .catch(() => {});
  }, [open, plans.length]);

  /* ---------- Pre-fill name when initialName changes ---------- */

  useEffect(() => {
    if (initialName) setName(initialName);
  }, [initialName]);

  useEffect(() => {
    if (initialProjectId) setProjectId(initialProjectId);
  }, [initialProjectId]);

  /* ---------- Reset ---------- */

  const reset = () => {
    setPhase("form");
    setDeployMode("upload");
    setName(initialName ?? "");
    setArtifactMode("file");
    setFile(null);
    setHtmlCode("");
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
    setProjectId(initialProjectId ?? "");
    setDeploymentId("");
    setDeployUrl("");
    setDeployError("");
    setUploadProgress(0);
    pollingRef.current = false;
  };

  /* ---------- File picker ---------- */

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) {
      setFile(f);
      setDeployError("");
    }
  };

  const handleFileDrop = (droppedFile: File) => {
    setArtifactMode("file");
    setFile(droppedFile);
    setDeployError("");
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleModeChange = (mode: ArtifactMode) => {
    if (isBusy || artifactMode === mode) return;
    setArtifactMode(mode);
    setFile(null);
    setHtmlCode("");
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleDeployModeChange = (mode: DeployMode) => {
    if (isBusy || deployMode === mode) return;
    setDeployMode(mode);
    setDeployError("");
    if (phase !== "form") {
      setPhase("form");
    }
  };

  /* ---------- Deploy flow ---------- */

  const handleDeploy = async () => {
    const artifact = deploymentFile;
    if (!artifact) {
      setDeployError(t("deployDialog.error.selectArtifact"));
      setPhase("failed");
      return;
    }
    const artifactType = artifactTypeForFile(artifact);
    if (artifactError || !artifactType) {
      setDeployError(artifactError || t("deployDialog.error.selectArtifact"));
      setPhase("failed");
      return;
    }
    setPhase("uploading");
    setUploadProgress(10);

    let createdProjectId: string | null = null;

    try {
      let pid = projectId;

      /* ① Create project (skip if re-deploying) */
      if (!pid) {
        const project = await apiPost<{ project_id: string }>("/api/projects", {
          name: name.trim(),
        });
        pid = project.project_id;
        createdProjectId = pid;
        setProjectId(pid);
      } else if (name.trim() !== initialName?.trim()) {
        await apiPatch(`/api/projects/${pid}`, { name: name.trim() });
      }
      setUploadProgress(25);
      const deploySource = "web";

      /* ② Compute SHA-256 */
      const sha256 = await computeSHA256(artifact);
      setUploadProgress(35);

      /* ③ Create deployment */
      const deploy = await apiPost<{
        deployment_id: string;
        upload: { upload_url: string; upload_headers?: Record<string, string> };
      }>(`/api/projects/${pid}/deployments`, {
        source: deploySource,
        artifact_type: artifactType,
        filename: artifact.name,
        file_size: artifact.size,
        sha256,
      });
      setDeploymentId(deploy.deployment_id);
      setUploadProgress(50);

      /* ④ Upload artifact to R2 */
      const xhr = new XMLHttpRequest();
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable) {
          setUploadProgress(50 + Math.round((e.loaded / e.total) * 40));
        }
      };
      await new Promise<void>((resolve, reject) => {
        xhr.onload = () =>
          xhr.status >= 200 && xhr.status < 300
            ? resolve()
            : reject(new Error(t("deployDialog.error.uploadFailed", { status: xhr.status })));
        xhr.onerror = () => reject(new Error(t("deployDialog.error.networkError")));
        xhr.open("PUT", deploy.upload.upload_url);
        const uploadHeaders =
          deploy.upload.upload_headers ??
          (artifactType === "html"
            ? { "content-type": "text/html; charset=utf-8" }
            : { "content-type": "application/zip" });
        for (const [key, value] of Object.entries(uploadHeaders)) {
          xhr.setRequestHeader(key, value);
        }
        xhr.send(artifact);
      });
      setUploadProgress(92);

      /* ⑤ Complete upload */
      await apiPost(`/api/deployments/${deploy.deployment_id}/complete-upload`, {});
      setUploadProgress(100);

      /* ⑥ Poll deployment status */
      setPhase("processing");
      pollingRef.current = true;
      pollStatus(deploy.deployment_id);
    } catch (err) {
      /* 如果是新创建的项目且上传失败，删除该项目 */
      if (createdProjectId) {
        apiDel(`/api/projects/${createdProjectId}`).catch(() => {});
      }
      setDeployError(
        err instanceof Error ? err.message : t("deployDialog.error.deployFailedGeneric"),
      );
      setPhase("failed");
    }
  };

  /* ---------- Polling ---------- */

  const pollStatus = async (id: string) => {
    while (pollingRef.current) {
      await new Promise((r) => setTimeout(r, 2000));
      if (!pollingRef.current) return;
      try {
        const result = await apiGet<{
          status: string;
          url?: string;
          error_message?: string;
        }>(`/api/deployments/${id}`);

        if (result.status === "success") {
          setDeployUrl(result.url ?? "");
          setPhase("success");
          pollingRef.current = false;
          onDeployed?.();
          return;
        }
        if (isFinalFailure(result.status)) {
          setDeployError(result.error_message ?? t("deployDialog.error.deployFailedGeneric"));
          setPhase("failed");
          pollingRef.current = false;
          return;
        }
      } catch {
        /* continue polling */
      }
    }
  };

  /* ---------- Cleanup on unmount ---------- */

  useEffect(() => {
    return () => {
      pollingRef.current = false;
    };
  }, []);

  /* ---------- Close ---------- */

  const handleClose = () => {
    if (isBusy) return;
    pollingRef.current = false;
    onClose();
    setTimeout(reset, 200);
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <button
        type="button"
        className="absolute inset-0 bg-black/40 backdrop-blur-sm"
        onClick={handleClose}
        aria-label={t("deployDialog.closeDialog")}
      />
      <div className="relative w-full max-w-2xl mx-4 max-h-[85vh] overflow-y-auto rounded-2xl border border-border bg-card tactile-elevated shadow-[0_25px_80px_-16px_rgba(0,0,0,0.5)]">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-border bg-surface/80 backdrop-blur-md px-5 py-3 rounded-t-2xl">
          <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
            <span className="h-1.5 w-1.5 rounded-full bg-plasma live-dot shadow-[0_0_8px_var(--plasma)]" />
            {t("deployDialog.title")}
          </div>
          <button
            type="button"
            onClick={handleClose}
            disabled={isBusy}
            className="flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground hover:text-foreground transition-colors disabled:opacity-40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-5 p-6">
          <div className="grid gap-2.5 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => handleDeployModeChange("cli")}
              disabled={isBusy}
              className={`flex items-start gap-2.5 rounded-xl border p-3 text-left transition-all disabled:opacity-50 ${
                deployMode === "cli"
                  ? "border-plasma/45 bg-plasma/[0.055] shadow-[0_16px_42px_-32px_var(--plasma)]"
                  : "border-border bg-background/35 hover:border-border-strong"
              }`}
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg tactile text-plasma">
                <Terminal className="h-4 w-4" />
              </span>
              <span>
                <span className="block text-sm font-semibold text-foreground">
                  {t("deployDialog.cliDeploy")}
                </span>
                <span className="mt-0.5 block truncate text-[12px] leading-5 text-muted-foreground">
                  {t("deployDialog.cliDeployDesc")}
                </span>
              </span>
            </button>
            <button
              type="button"
              onClick={() => handleDeployModeChange("upload")}
              disabled={isBusy}
              className={`flex items-start gap-2.5 rounded-xl border p-3 text-left transition-all disabled:opacity-50 ${
                deployMode === "upload"
                  ? "border-plasma/45 bg-plasma/[0.055] shadow-[0_16px_42px_-32px_var(--plasma)]"
                  : "border-border bg-background/35 hover:border-border-strong"
              }`}
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg tactile-inset text-muted-foreground">
                <Upload className="h-4 w-4" />
              </span>
              <span>
                <span className="block text-sm font-semibold text-foreground">
                  {t("deployDialog.uploadDeploy")}
                </span>
                <span className="mt-0.5 block truncate text-[12px] leading-5 text-muted-foreground">
                  {t("deployDialog.uploadDeployDesc")}
                </span>
              </span>
            </button>
          </div>

          {deployMode === "cli" ? (
            <CliDeployPanel />
          ) : (
            <>
              {/* Project name */}
              <div className="space-y-1.5">
                <label htmlFor="deploy-project-name" className="flex items-center justify-between">
                  <span className="text-sm font-medium text-foreground">
                    {t("deployDialog.appName")}{" "}
                    <span className="font-mono text-[11px] text-muted-foreground">
                      (Identifier)
                    </span>
                  </span>
                  <span className="font-mono text-[10px] text-muted-foreground">required</span>
                </label>
                <div className="flex items-center rounded-lg border border-border bg-background/60 transition focus-ring-tight focus-within:ring-2 focus-within:ring-plasma/20">
                  <input
                    id="deploy-project-name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    disabled={isBusy}
                    placeholder={t("deployDialog.appNamePlaceholder")}
                    className="h-10 flex-1 bg-transparent px-3 font-mono text-sm text-foreground placeholder:text-muted-foreground/70 focus:outline-none disabled:opacity-50"
                  />
                </div>
                <p className="font-mono text-[11px] text-muted-foreground">
                  {t("deployDialog.appNameHint")}
                </p>
              </div>

              <div className="flex items-center gap-3">
                <div className="h-px flex-1 bg-border" />
                <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                  Artifact
                </span>
                <div className="h-px flex-1 bg-border" />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-3">
                  <label
                    htmlFor="deploy-artifact-file"
                    className="text-sm font-medium text-foreground"
                  >
                    {t("deployDialog.artifact")}{" "}
                    <span className="font-mono text-[11px] text-muted-foreground">
                      (.zip / .html)
                    </span>
                  </label>
                  <div className="inline-flex rounded-lg border border-border bg-background/60 p-0.5">
                    <button
                      type="button"
                      onClick={() => handleModeChange("file")}
                      disabled={isBusy}
                      className={`h-7 rounded-md px-3 text-[11px] font-medium transition-colors disabled:opacity-50 ${
                        artifactMode === "file"
                          ? "bg-foreground text-background"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {t("deployDialog.uploadFile")}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleModeChange("html")}
                      disabled={isBusy}
                      className={`h-7 rounded-md px-3 text-[11px] font-medium transition-colors disabled:opacity-50 ${
                        artifactMode === "html"
                          ? "bg-foreground text-background"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {t("deployDialog.pasteHtml")}
                    </button>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-3 font-mono text-[10px] text-muted-foreground">
                  <span className="text-sm font-medium text-foreground">
                    {artifactMode === "file"
                      ? file
                        ? file.name
                        : t("deployDialog.noFileSelected")
                      : htmlCode.trim()
                        ? "source.html"
                        : t("deployDialog.noHtmlPasted")}
                  </span>
                  <span className="font-mono text-[10px] text-muted-foreground">
                    {uploadMaxBytes !== null
                      ? t("deployDialog.currentLimit", { size: formatBytes(uploadMaxBytes) })
                      : t("deployDialog.readingLimit")}
                  </span>
                </div>
                {artifactMode === "html" && phase === "form" && (
                  <textarea
                    value={htmlCode}
                    onChange={(event) => setHtmlCode(event.target.value)}
                    disabled={isBusy}
                    spellCheck={false}
                    placeholder={t("deployDialog.htmlPlaceholder")}
                    className="min-h-56 w-full resize-y rounded-xl border border-border bg-background/60 p-4 font-mono text-xs leading-relaxed text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:ring-2 focus:ring-plasma/20 disabled:opacity-50"
                  />
                )}
                <div className="flex items-center justify-between gap-3 font-mono text-[10px] text-muted-foreground">
                  <span>
                    {artifactMode === "html"
                      ? t("deployDialog.htmlPublishedAsIndex")
                      : t("deployDialog.htmlFileAsIndex")}
                  </span>
                  {deploymentFile && <span>{formatBytes(deploymentFile.size)}</span>}
                </div>
                {visibleArtifactError && (
                  <p className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-[12px] text-destructive">
                    {visibleArtifactError}
                  </p>
                )}

                {/* Hidden file input */}
                <input
                  id="deploy-artifact-file"
                  ref={fileInputRef}
                  type="file"
                  accept=".zip,.html,text/html,application/zip"
                  className="hidden"
                  onChange={handleFileSelect}
                />

                {phase === "uploading" ? (
                  <UploadingStatus progress={uploadProgress} />
                ) : phase === "processing" ? (
                  <ProcessingStatus />
                ) : phase === "success" ? (
                  <SuccessStatus
                    url={deployUrl}
                    projectId={projectId}
                    deploymentId={deploymentId}
                    onClose={handleClose}
                  />
                ) : phase === "failed" ? (
                  <FailedStatus message={deployError} onClose={handleClose} />
                ) : artifactMode === "html" ? (
                  <button
                    type="button"
                    onClick={handleDeploy}
                    disabled={isBusy || !htmlCode.trim() || Boolean(artifactError)}
                    className="inline-flex h-10 w-full items-center justify-center rounded-lg bg-plasma px-4 text-sm font-medium text-white shadow-[inset_0_1px_0_0_rgb(255_255_255/0.18)] transition-all duration-[220ms] ease-[cubic-bezier(0.16,1,0.3,1)] hover:-translate-y-[1px] hover:shadow-[inset_0_1px_0_0_rgb(255_255_255/0.18),0_14px_36px_-8px_rgba(0,0,0,0.45)] active:translate-y-0 active:scale-[.985] disabled:translate-y-0 disabled:opacity-50"
                  >
                    {t("deployDialog.deployHtml")}
                  </button>
                ) : (
                  <DropzoneArea
                    fileName={file?.name ?? ""}
                    onPickFile={() => fileInputRef.current?.click()}
                    onDropFile={handleFileDrop}
                    onClear={() => setFile(null)}
                    onDeploy={handleDeploy}
                    deploying={isBusy}
                    fileError={artifactError}
                  />
                )}
              </div>
            </>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-border bg-surface/60 px-5 py-2.5 font-mono text-[10px] uppercase tracking-wider text-muted-foreground rounded-b-2xl">
          <span>{t("deployDialog.region")}</span>
          <span>{t("deployDialog.runtime")}</span>
        </div>
      </div>
    </div>
  );
}
