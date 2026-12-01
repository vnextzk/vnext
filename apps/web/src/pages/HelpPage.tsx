import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Bot,
  Check,
  Copy,
  FileUp,
  Folder,
  MessageSquare,
  MoreHorizontal,
  PanelLeft,
  Package,
  Plus,
  Settings,
  Sparkles,
  Square,
  Terminal,
  Upload,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { motion } from "motion/react";
import { Nav } from "../components/nav.js";

type HelpDemo = "agent" | "web" | "cli";

function AgentDemoStage() {
  const { t } = useTranslation();
  const [phase, setPhase] = useState(0);
  const [cycle, setCycle] = useState(0);
  const [deployMode, setDeployMode] = useState<"first" | "repeat">("first");
  const chatScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const stepCount = deployMode === "first" ? 5 : 3;
    const finalPhase = stepCount + 2;
    const timers = [
      window.setTimeout(() => setPhase(1), 800),
      window.setTimeout(() => setPhase(2), 2_300),
      window.setTimeout(() => setPhase(3), 3_400),
      window.setTimeout(() => setPhase(4), 4_500),
      window.setTimeout(() => setPhase(5), 5_500),
      ...(deployMode === "first"
        ? [window.setTimeout(() => setPhase(6), 6_500), window.setTimeout(() => setPhase(7), 7_500)]
        : []),
      window.setTimeout(() => {
        setPhase(0);
        setCycle((value) => value + 1);
      }, finalPhase * 1_000 + 4_000),
    ];
    return () => timers.forEach(window.clearTimeout);
  }, [cycle, deployMode]);

  useEffect(() => {
    const node = chatScrollRef.current;
    if (!node) return;
    node.scrollTo({ top: node.scrollHeight, behavior: "smooth" });
  }, [phase]);

  const firstDeploySteps = [
    {
      phase: 3,
      title: t("help.agent.steps.install.title"),
      desc: t("help.agent.steps.install.desc"),
      command: "npm install -g @vnxt/cli",
    },
    {
      phase: 4,
      title: t("help.agent.steps.auth.title"),
      desc: t("help.agent.steps.auth.desc"),
      command: "vnext login",
    },
    {
      phase: 5,
      title: t("help.agent.steps.build.title"),
      desc: t("help.agent.steps.build.desc"),
    },
    {
      phase: 6,
      title: t("help.agent.steps.deploy.title"),
      desc: t("help.agent.steps.deploy.desc"),
      command: "vnext deploy",
    },
    {
      phase: 7,
      title: t("help.agent.steps.done.title"),
      desc: t("help.agent.steps.done.desc"),
      command: "https://mysite.vnxt.cc",
    },
  ];

  const repeatDeploySteps = [
    {
      phase: 3,
      title: t("help.agent.steps.build.title"),
      desc: t("help.agent.steps.build.desc"),
    },
    {
      phase: 4,
      title: t("help.agent.steps.deploy.title"),
      desc: t("help.agent.steps.deploy.desc"),
      command: "vnext deploy",
    },
    {
      phase: 5,
      title: t("help.agent.steps.done.title"),
      desc: t("help.agent.steps.done.desc"),
      command: "https://mysite.vnxt.cc",
    },
  ];

  const agentSteps = deployMode === "first" ? firstDeploySteps : repeatDeploySteps;
  const finalStepPhase = agentSteps.at(-1)?.phase ?? 0;

  const firstDeployPrompt = (
    <>
      {t("help.demo.promptIntro")}
      <br />
      <span className="rounded bg-foreground/[0.055] px-1.5 py-0.5 font-mono text-[12px] text-foreground">
        curl -sL https://vnext.cc/skill.md
      </span>
      <br />
      {t("help.demo.promptOutro")
        .split("\n")
        .map((line, index) => (
          <span key={line}>
            {index > 0 ? <br /> : null}
            {line}
          </span>
        ))}
    </>
  );

  const prompt = deployMode === "first" ? firstDeployPrompt : t("help.demo.redeployPrompt");

  function changeDeployMode(nextMode: "first" | "repeat") {
    setDeployMode(nextMode);
    setPhase(0);
    setCycle((value) => value + 1);
  }

  return (
    <section className="overflow-hidden rounded-xl border border-border bg-card shadow-[0_24px_80px_-54px_color-mix(in_oklab,var(--foreground)_45%,transparent)]">
      <div className="grid h-[calc(100vh-14rem)] min-h-[360px] md:grid-cols-[190px_minmax(0,1fr)]">
        <aside className="hidden border-r border-border bg-surface/60 p-3 md:flex md:flex-col">
          <div>
            <div className="mb-5 flex h-7 items-center gap-3 text-muted-foreground">
              <div className="flex shrink-0 items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full border border-red-500/35 bg-red-400" />
                <span className="h-2.5 w-2.5 rounded-full border border-amber-500/35 bg-amber-400" />
                <span className="h-2.5 w-2.5 rounded-full border border-emerald-500/35 bg-emerald-400" />
              </div>
              <PanelLeft className="ml-1 h-3.5 w-3.5 shrink-0 text-muted-foreground/70" />
              <ArrowLeft className="h-3.5 w-3.5 shrink-0 text-muted-foreground/70" />
              <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground/30" />
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 rounded-lg bg-accent px-2.5 py-1.5 text-[12px] font-medium text-foreground">
                <MessageSquare className="h-3.5 w-3.5" />
                {t("help.stage.newChat")}
              </div>
            </div>
            <div className="mt-5 px-2.5 font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
              {t("help.stage.project")}
            </div>
            <div className="mt-2 rounded-lg px-2.5 py-2 text-[12px] text-foreground">
              <div className="flex items-center gap-2">
                <Folder className="h-3.5 w-3.5 text-muted-foreground" />
                <span className="truncate font-medium">my-web-site</span>
              </div>
              <div className="mt-2 rounded-md bg-background/55 px-2 py-1.5 text-[11px] leading-4 text-muted-foreground">
                {t("help.stage.publishSession")}
              </div>
            </div>
          </div>
          <div className="mt-auto flex items-center gap-2 px-2.5 py-2 text-[12px] font-medium text-foreground/75">
            <Settings className="h-3.5 w-3.5 text-muted-foreground" />
            {t("help.stage.settings")}
          </div>
        </aside>

        <div className="flex min-h-0 min-w-0 flex-col bg-background">
          <div className="flex h-12 items-center justify-between border-b border-border bg-background px-4 sm:px-5">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="truncate text-[13px] font-medium tracking-tight text-foreground/65">
                {t("help.stage.agentPromptTitle")}
              </div>
              <MoreHorizontal className="h-4 w-4 shrink-0 text-muted-foreground" />
            </div>
            <div className="flex shrink-0 items-center gap-3">
              <div className="inline-flex rounded-full border border-border bg-muted/35 p-0.5 text-[11px] font-medium text-muted-foreground">
                <button
                  type="button"
                  onClick={() => changeDeployMode("first")}
                  className={`rounded-full px-2.5 py-1 transition ${
                    deployMode === "first" ? "bg-card text-foreground shadow-sm" : "hover:text-foreground"
                  }`}
                >
                  {t("help.stage.firstDeploy")}
                </button>
                <button
                  type="button"
                  onClick={() => changeDeployMode("repeat")}
                  className={`rounded-full px-2.5 py-1 transition ${
                    deployMode === "repeat" ? "bg-card text-foreground shadow-sm" : "hover:text-foreground"
                  }`}
                >
                  {t("help.stage.redeploy")}
                </button>
              </div>
              <Square className="h-4 w-4 text-muted-foreground" />
              <PanelLeft className="h-4 w-4 text-muted-foreground" />
            </div>
          </div>
          <div
            ref={chatScrollRef}
            className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4 [scrollbar-color:color-mix(in_oklab,var(--muted-foreground)_28%,transparent)_transparent] [scrollbar-width:thin] [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-foreground/15 [&::-webkit-scrollbar-track]:bg-transparent sm:p-5"
          >
            <div
              className={`flex justify-end transition-all duration-500 ${
                phase >= 2 ? "translate-y-0 opacity-100" : "translate-y-2 opacity-0"
              }`}
            >
              <div className="max-w-[82%] rounded-lg rounded-br-sm bg-muted px-3.5 py-2.5 text-[12px] leading-5 text-foreground">
                {prompt}
              </div>
            </div>

            <div
              className={`max-w-[88%] transition-all duration-500 ${
                phase >= 3 ? "translate-y-0 opacity-100" : "translate-y-2 opacity-0"
              }`}
            >
              <div className="mb-2 flex items-center gap-2 text-[13px] font-semibold">
                <Bot className="h-4 w-4 text-plasma" />
                Agent
              </div>
              <div className="w-fit min-w-[420px] max-w-full rounded-lg border border-border/70 bg-card/45 p-3.5 shadow-[0_1px_8px_rgba(0,0,0,0.025)]">
                <p className="text-[12px] font-medium leading-5 text-foreground">
                  {t("help.agent.replyIntro")}
                </p>
                <div className="mt-3 space-y-2">
                  {agentSteps
                    .filter((step) => phase >= step.phase)
                    .map((step) => {
                      const completed = phase > step.phase || step.phase === finalStepPhase;
                      const active = phase === step.phase && step.phase < finalStepPhase;
                      return (
                        <div
                          key={step.title}
                          className="grid grid-cols-[18px_minmax(0,1fr)] gap-2 transition"
                        >
                          <div
                            className={`mt-0.5 flex h-4 w-4 items-center justify-center rounded-full ${
                              completed
                                ? "bg-emerald-live text-white"
                                : active
                                  ? "bg-plasma/15 text-plasma"
                                  : "bg-muted text-muted-foreground"
                            }`}
                          >
                            {completed ? (
                              <Check className="h-3 w-3" />
                            ) : (
                              <span
                                className={`h-1.5 w-1.5 rounded-full ${
                                  active ? "animate-pulse bg-plasma" : "bg-muted-foreground/55"
                                }`}
                              />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="text-[12px] font-semibold leading-4 text-foreground">
                              {step.title}
                            </div>
                            <div className="mt-0.5 text-[11px] leading-4 text-muted-foreground">
                              {step.desc}
                            </div>
                            {step.command ? (
                              <div className="mt-1 truncate font-mono text-[11px] text-plasma">
                                {step.command}
                              </div>
                            ) : null}
                          </div>
                        </div>
                      );
                    })}
                </div>
              </div>
            </div>
          </div>

          <div className="shrink-0 border-t border-border bg-muted/15 p-3">
            <div className="relative h-[132px] rounded-xl border border-border bg-card px-4 pb-10 pt-3 text-[12px] leading-5 text-muted-foreground shadow-[0_2px_10px_rgba(0,0,0,0.02)]">
              <div className="h-[78px] overflow-hidden">
                {phase === 1 ? (
                  prompt
                ) : (
                  <span className="text-muted-foreground/35">{t("help.stage.placeholder")}</span>
                )}
              </div>
              <Plus className="absolute bottom-5 left-4 h-4 w-4 text-muted-foreground" />
              <div
                className={`absolute bottom-3.5 right-4 flex h-8 w-8 items-center justify-center rounded-full transition ${
                  phase === 1 ? "bg-foreground text-background" : "bg-muted text-muted-foreground"
                }`}
              >
                <ArrowUp className="h-4 w-4" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function WebUploadDemoStage() {
  const { t } = useTranslation();
  const panelRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLDivElement>(null);
  const dropzoneRef = useRef<HTMLDivElement>(null);
  const startButtonRef = useRef<HTMLDivElement>(null);
  const copyButtonRef = useRef<HTMLSpanElement>(null);
  const [view, setView] = useState<"empty" | "selected" | "uploading" | "processing" | "success">(
    "empty",
  );
  const [inputValue, setInputValue] = useState("");
  const [inputFocused, setInputFocused] = useState(false);
  const [dropHover, setDropHover] = useState(false);
  const [progress, setProgress] = useState(0);
  const [copied, setCopied] = useState(false);
  const [cursor, setCursor] = useState({ x: 720, y: 230, visible: false, clicking: false, ms: 600 });
  const [dragFile, setDragFile] = useState({
    x: 560,
    y: 440,
    visible: false,
    grabbed: false,
    ms: 600,
  });
  const sleep = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));

  function pointFor(ref: React.RefObject<HTMLElement | null>, offsetX = 0, offsetY = 0) {
    const panel = panelRef.current;
    const node = ref.current;
    if (!panel || !node) return { x: 0, y: 0 };
    const panelRect = panel.getBoundingClientRect();
    const rect = node.getBoundingClientRect();
    return {
      x: rect.left - panelRect.left + rect.width / 2 + offsetX,
      y: rect.top - panelRect.top + rect.height / 2 + offsetY,
    };
  }

  useEffect(() => {
    let cancelled = false;
    async function runDemo() {
      setView("empty");
      setInputValue("");
      setInputFocused(false);
      setDropHover(false);
      setProgress(0);
      setCopied(false);

      const panel = panelRef.current;
      const startX = panel ? panel.clientWidth - 150 : 560;
      const startY = panel ? panel.clientHeight - 78 : 440;
      setDragFile({ x: startX, y: startY, visible: false, grabbed: false, ms: 0 });
      setCursor({ x: (panel?.clientWidth ?? 720) + 50, y: (panel?.clientHeight ?? 460) / 2, visible: true, clicking: false, ms: 0 });
      await sleep(800);
      if (cancelled) return;

      setCursor({ ...pointFor(inputRef), visible: true, clicking: false, ms: 600 });
      await sleep(650);
      if (cancelled) return;
      setCursor((value) => ({ ...value, clicking: true, ms: 100 }));
      await sleep(150);
      setCursor((value) => ({ ...value, clicking: false, ms: 100 }));
      setInputFocused(true);

      for (const letter of "my-site") {
        if (cancelled) return;
        setInputValue((value) => value + letter);
        await sleep(90);
      }
      await sleep(400);
      if (cancelled) return;
      setInputFocused(false);

      setDragFile({ x: startX, y: startY, visible: true, grabbed: false, ms: 0 });
      await sleep(200);
      if (cancelled) return;
      setCursor({ x: startX + 28, y: startY + 20, visible: true, clicking: false, ms: 700 });
      await sleep(750);
      if (cancelled) return;
      setCursor((value) => ({ ...value, clicking: true, ms: 100 }));
      setDragFile((value) => ({ ...value, grabbed: true, ms: 120 }));
      await sleep(150);

      const dropPoint = pointFor(dropzoneRef, 0, 0);
      setCursor({ ...dropPoint, visible: true, clicking: true, ms: 800 });
      setDragFile({ x: dropPoint.x + 10, y: dropPoint.y + 20, visible: true, grabbed: true, ms: 800 });
      await sleep(850);
      if (cancelled) return;
      setDropHover(true);
      await sleep(400);
      if (cancelled) return;
      setCursor((value) => ({ ...value, clicking: false, ms: 100 }));
      setDragFile((value) => ({ ...value, visible: false, grabbed: false, ms: 200 }));
      await sleep(200);
      setDropHover(false);
      setView("selected");
      await sleep(800);
      if (cancelled) return;

      setCursor({ ...pointFor(startButtonRef), visible: true, clicking: false, ms: 600 });
      await sleep(650);
      setCursor((value) => ({ ...value, clicking: true, ms: 100 }));
      await sleep(150);
      setCursor((value) => ({ ...value, clicking: false, ms: 100 }));
      setView("uploading");
      setCursor({ ...pointFor(inputRef, 400, 0), visible: true, clicking: false, ms: 1000 });

      let nextProgress = 0;
      while (nextProgress < 100) {
        if (cancelled) return;
        nextProgress = Math.min(100, nextProgress + 14 + Math.floor(Math.random() * 16));
        setProgress(nextProgress);
        await sleep(160);
      }
      await sleep(600);
      if (cancelled) return;
      setView("processing");
      await sleep(2500);
      if (cancelled) return;
      setView("success");
      await sleep(1000);
      if (cancelled) return;

      setCursor({ ...pointFor(copyButtonRef), visible: true, clicking: false, ms: 600 });
      await sleep(650);
      setCursor((value) => ({ ...value, clicking: true, ms: 100 }));
      await sleep(150);
      setCursor((value) => ({ ...value, clicking: false, ms: 100 }));
      setCopied(true);
      await sleep(800);
      if (cancelled) return;
      setCopied(false);
      setCursor((value) => ({ ...value, visible: false, ms: 400 }));
      await sleep(1000);
      if (!cancelled) runDemo();
    }

    const kickoff = window.setTimeout(runDemo, 500);
    return () => {
      cancelled = true;
      window.clearTimeout(kickoff);
    };
  }, []);

  const fileSelected = view !== "empty";

  return (
    <section className="overflow-hidden rounded-xl border border-border bg-card shadow-[0_24px_80px_-54px_color-mix(in_oklab,var(--foreground)_45%,transparent)]">
      <div className="flex h-[calc(100vh-14rem)] min-h-[360px] flex-col">
        <div className="flex h-12 items-center justify-between border-b border-border bg-background px-4 sm:px-5">
          <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
            <span className="h-1.5 w-1.5 rounded-full bg-plasma shadow-[0_0_8px_var(--plasma)]" />
            {t("deployDialog.title")}
          </div>
          <X className="h-4 w-4 text-muted-foreground" />
        </div>

        <div className="min-h-0 flex-1 overflow-hidden p-5">
          <div ref={panelRef} className="relative mx-auto flex h-full max-w-2xl flex-col">
            <div
              className="pointer-events-none absolute left-0 top-0 z-30"
              style={{
                opacity: cursor.visible ? 1 : 0,
                transform: `translate(${cursor.x}px, ${cursor.y}px) scale(${cursor.clicking ? 0.82 : 1})`,
                transition: `transform ${cursor.ms}ms cubic-bezier(0.25,1,0.3,1), opacity 300ms`,
              }}
            >
              <svg
                className="drop-shadow-[0_3px_5px_rgba(0,0,0,0.35)]"
                width="22"
                height="22"
                viewBox="0 0 24 24"
                fill="none"
                aria-hidden="true"
              >
                <path
                  d="M5.5 3L18.5 16H11.5L9 21L5.5 3Z"
                  fill="black"
                  stroke="white"
                  strokeWidth="1.5"
                  strokeLinejoin="round"
                />
              </svg>
            </div>
            <div
              className="pointer-events-none absolute left-0 top-0 z-20 flex items-center gap-2 rounded-lg border border-border bg-card/95 px-3 py-2 font-mono text-[12px] font-semibold text-foreground shadow-[0_12px_26px_rgba(0,0,0,0.16)]"
              style={{
                opacity: dragFile.visible ? 1 : 0,
                transform: `translate(${dragFile.x}px, ${dragFile.y}px) scale(${dragFile.grabbed ? 1.05 : 1}) rotate(${dragFile.grabbed ? 2 : 0}deg)`,
                transition: `transform ${dragFile.ms}ms cubic-bezier(0.25,1,0.3,1), opacity 300ms`,
              }}
            >
              <FileUp className="h-3.5 w-3.5 text-plasma" />
              dist.zip
            </div>
            <div className="grid gap-2.5 sm:grid-cols-2">
              <div className="flex items-start gap-2.5 rounded-xl border border-border bg-background/35 p-3 opacity-65">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg tactile text-muted-foreground">
                  <Terminal className="h-4 w-4" />
                </span>
                <span>
                  <span className="block text-sm font-semibold text-foreground">
                    {t("deployDialog.cliDeploy")}
                  </span>
                  <span className="mt-0.5 block text-[12px] leading-5 text-muted-foreground">
                    {t("deployDialog.cliDeployDesc")}
                  </span>
                </span>
              </div>
              <div className="flex items-start gap-2.5 rounded-xl border border-plasma/45 bg-plasma/[0.055] p-3 shadow-[0_16px_42px_-32px_var(--plasma)]">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg tactile-inset text-plasma">
                  <Upload className="h-4 w-4" />
                </span>
                <span>
                  <span className="block text-sm font-semibold text-foreground">
                    {t("deployDialog.uploadDeploy")}
                  </span>
                  <span className="mt-0.5 block text-[12px] leading-5 text-muted-foreground">
                    {t("deployDialog.uploadDeployDesc")}
                  </span>
                </span>
              </div>
            </div>

            <div className="mt-4 space-y-4">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-foreground">
                    {t("deployDialog.appName")}{" "}
                    <span className="font-mono text-[11px] text-muted-foreground">
                      (Identifier)
                    </span>
                  </span>
                  <span className="font-mono text-[10px] text-muted-foreground">required</span>
                </div>
                <div
                  ref={inputRef}
                  className={`flex h-10 items-center rounded-lg border bg-background/60 px-3 font-mono text-sm transition ${
                    inputFocused
                      ? "border-plasma/50 text-foreground shadow-[0_0_0_3px_rgba(107,92,255,0.08)]"
                      : "border-border text-muted-foreground/55"
                  }`}
                >
                  {inputValue ? (
                    <span className="text-foreground">
                      {inputValue}
                      {inputFocused ? <span className="animate-pulse text-plasma">|</span> : null}
                    </span>
                  ) : (
                    t("deployDialog.appNamePlaceholder")
                  )}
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
                  <span className="text-sm font-medium text-foreground">
                    {t("deployDialog.artifact")}{" "}
                    <span className="font-mono text-[11px] text-muted-foreground">
                      (.zip / .html)
                    </span>
                  </span>
                  <div className="inline-flex rounded-lg border border-border bg-background/60 p-0.5">
                    <span className="h-7 rounded-md bg-foreground px-3 py-1.5 text-[11px] font-medium text-background">
                      {t("deployDialog.uploadFile")}
                    </span>
                    <span className="h-7 rounded-md px-3 py-1.5 text-[11px] font-medium text-muted-foreground">
                      {t("deployDialog.pasteHtml")}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <span className="truncate text-sm font-medium text-foreground">
                    {fileSelected ? "dist.zip" : t("deployDialog.noFileSelected")}
                  </span>
                  <span className="font-mono text-[10px] text-muted-foreground">
                    {t("deployDialog.currentLimit", { size: "50 MB" })}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3 font-mono text-[10px] text-muted-foreground">
                  <span>{t("deployDialog.htmlFileAsIndex")}</span>
                  {fileSelected ? <span>14.2 MB</span> : null}
                </div>

                <div className="relative mt-2 h-[168px] overflow-hidden">
                  {view === "empty" ? (
                    <div
                      ref={dropzoneRef}
                      className={`flex h-full flex-col items-center justify-center gap-3 rounded-xl border border-dashed bg-background/40 px-6 text-center transition-all ${
                        dropHover
                          ? "border-plasma bg-plasma/[0.05] shadow-[0_0_0_3px_rgba(107,92,255,0.1)]"
                          : "border-border"
                      }`}
                    >
                      <div className="relative flex h-12 w-12 items-center justify-center rounded-xl border border-border bg-card tactile-inset">
                        <Package className="h-5 w-5 text-muted-foreground" />
                        <span className="absolute -bottom-1 -right-1 h-3 w-3 rounded-full border border-background bg-plasma shadow-[0_0_12px_-2px_var(--plasma)]" />
                      </div>
                      <p className="text-sm font-medium text-foreground">
                        {t("deployDialog.dropzoneHint")}
                      </p>
                      <div className="space-y-1 text-[11px] leading-relaxed text-muted-foreground">
                        <p>{t("deployDialog.staticOnly")}</p>
                        <p>{t("deployDialog.zipIndexHint")}</p>
                      </div>
                    </div>
                  ) : view === "selected" ? (
                    <div className="flex h-full items-center gap-4 rounded-xl border border-border bg-background/40 p-4">
                      <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-plasma/10 text-plasma">
                        <FileUp className="h-6 w-6" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-foreground">dist.zip</p>
                        <p className="mt-1 font-mono text-[11px] text-muted-foreground">14.2 MB</p>
                      </div>
                      <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-border text-muted-foreground">
                        <X className="h-3.5 w-3.5" />
                      </div>
                      <div
                        ref={startButtonRef}
                        className={`inline-flex h-9 items-center justify-center rounded-lg bg-plasma px-4 text-sm font-medium text-white shadow-[inset_0_1px_0_0_rgb(255_255_255/0.18)] transition ${
                          cursor.clicking ? "scale-95 brightness-95" : ""
                        }`}
                      >
                        {t("deployDialog.startDeploy")}
                      </div>
                    </div>
                  ) : view === "uploading" ? (
                    <div className="flex h-full flex-col justify-center rounded-xl border border-border bg-background/40 p-6">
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
                  ) : view === "processing" ? (
                    <div className="flex h-full flex-col justify-center rounded-xl border border-border bg-background/40 p-6">
                      <div className="mb-3 flex items-baseline justify-between">
                        <span className="font-mono text-xs uppercase tracking-wider text-muted-foreground">
                          EDGE_DISTRIBUTION
                        </span>
                        <span className="font-mono text-sm text-foreground">
                          {t("deployDialog.processing")}
                        </span>
                      </div>
                      <div className="grid grid-cols-12 gap-2 border-b border-dashed border-border pb-5">
                        {Array.from({ length: 12 }).map((_, index) => (
                          <span
                            // biome-ignore lint/suspicious/noArrayIndexKey: decorative demo dots
                            key={index}
                            className="h-1.5 w-1.5 animate-pulse rounded-full bg-plasma"
                            style={{ animationDelay: `${(index % 4) * 150}ms` }}
                          />
                        ))}
                      </div>
                      <p className="mt-4 font-mono text-[11px] text-muted-foreground">
                        {t("help.web.edgeDeploying")}
                      </p>
                    </div>
                  ) : (
                    <div className="flex h-full flex-col justify-center rounded-xl border border-emerald-live/20 bg-emerald-live/[0.035] p-5">
                      <div className="flex items-center gap-3">
                        <div className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-live text-white">
                          <Check className="h-4 w-4" />
                        </div>
                        <div>
                          <div className="text-sm font-semibold text-foreground">
                            {t("deployDialog.deployComplete")}
                          </div>
                          <div className="font-mono text-[11px] text-muted-foreground">
                            247 / 247 edge nodes
                          </div>
                        </div>
                      </div>
                      <div className="mt-4 flex items-center justify-between rounded-lg border border-border bg-card px-3 py-2">
                        <span className="truncate font-mono text-[12px] text-foreground">
                          https://my-site.vnxt.cc
                        </span>
                        <span
                          ref={copyButtonRef}
                          className={`ml-3 inline-flex shrink-0 items-center gap-1.5 rounded-md border border-border bg-background px-2 py-1 text-[11px] font-medium text-muted-foreground transition ${
                            copied ? "scale-95 bg-muted text-foreground" : ""
                          }`}
                        >
                          {copied ? (
                            <>
                              <Check className="h-3 w-3 text-emerald-live" />
                              {t("common.copied")}
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" />
                              {t("deployDialog.toast.copy")}
                            </>
                          )}
                        </span>
                      </div>
                      <div className="mt-3 text-[12px] font-medium text-plasma">
                        {t("deployDialog.openSite")} ↗
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="mt-auto flex items-center justify-between border-t border-border bg-surface/60 px-5 py-2.5 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
              <span>{t("deployDialog.region")}</span>
              <span>{t("deployDialog.runtime")}</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function PlaceholderDemoStage() {
  const { t } = useTranslation();
  return (
    <section className="flex h-[calc(100vh-14rem)] min-h-[360px] items-center justify-center rounded-xl border border-border bg-card text-sm text-muted-foreground">
      {t("help.status.placeholder")}
    </section>
  );
}

export function HelpPage() {
  const { t } = useTranslation();
  const [activeDemo, setActiveDemo] = useState<HelpDemo>("agent");
  const demos = [
    {
      key: "agent" as const,
      icon: Sparkles,
      title: t("help.cards.agent.title"),
    },
    {
      key: "web" as const,
      icon: FileUp,
      title: t("help.cards.web.title"),
    },
  ];

  return (
    <div className="min-h-screen bg-background text-foreground relative">
      <div className="fixed inset-0 bg-microdots pointer-events-none" />
      <div className="fixed inset-0 cockpit-vignette pointer-events-none" />

      <div className="relative min-h-screen">
        <Nav />

        <motion.main
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
          className="mx-auto grid max-w-7xl gap-4 px-6 pb-1 pt-5 lg:grid-cols-[180px_minmax(0,1fr)] lg:items-start"
        >
          <motion.aside
            initial={{ opacity: 0, x: -15 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.5, delay: 0.1, ease: [0.16, 1, 0.3, 1] }}
            className="rounded-xl border border-border bg-card/60 p-2"
          >
            {demos.map(({ key, icon: Icon, title }) => {
              const active = activeDemo === key;
              return (
              <button
                type="button"
                key={title}
                onClick={() => setActiveDemo(key)}
                className={`w-full rounded-lg px-2.5 py-2.5 text-left transition ${
                  active
                    ? "bg-plasma/[0.075] text-foreground"
                    : "text-muted-foreground opacity-75 hover:bg-muted/40"
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <div
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md ${
                      active ? "bg-card text-plasma shadow-sm" : "bg-muted/60 text-muted-foreground"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h2 className="truncate text-[13px] font-semibold tracking-tight">{title}</h2>
                  </div>
                </div>
              </button>
            );
            })}
            </motion.aside>

          <motion.div
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.6, delay: 0.15, ease: [0.16, 1, 0.3, 1] }}
            className="min-w-0"
          >
            {activeDemo === "agent" ? (
              <AgentDemoStage />
            ) : activeDemo === "web" ? (
              <WebUploadDemoStage />
            ) : (
              <PlaceholderDemoStage />
            )}
          </motion.div>
        </motion.main>
      </div>
    </div>
  );
}
