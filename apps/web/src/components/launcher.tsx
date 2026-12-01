import { ArrowUpRight, Check, Clipboard, Terminal } from "lucide-react";
import { useState, MouseEvent } from "react";
import { Trans, useTranslation } from "react-i18next";
import { Link, useLocation } from "react-router-dom";
import { toast } from "sonner";
import { motion, useMotionTemplate, useMotionValue } from "motion/react";
import { localeFromPathname } from "../lib/localized-routes.js";

export function Launcher() {
  const { t } = useTranslation();
  const location = useLocation();
  const [copied, setCopied] = useState(false);
  const [copiedFull, setCopiedFull] = useState(false);
  const agentInstruction = t("deployDialog.agentInstruction");
  const currentLocale = localeFromPathname(location.pathname);
  const helpPath = currentLocale ? `/${currentLocale}/help` : "/help";

  // Spotlight effect for the container
  const mouseX = useMotionValue(0);
  const mouseY = useMotionValue(0);

  function handleMouseMove({ currentTarget, clientX, clientY }: MouseEvent) {
    const { left, top } = currentTarget.getBoundingClientRect();
    mouseX.set(clientX - left);
    mouseY.set(clientY - top);
  }

  const copyAgentInstruction = async () => {
    await navigator.clipboard.writeText(agentInstruction);
    setCopied(true);
    toast.success(t("launcher.toast.copiedInstruction"));
    window.setTimeout(() => setCopied(false), 2000);
  };

  const copyFullSkill = async () => {
    const response = await fetch("/skill.md");
    const text = await response.text();
    await navigator.clipboard.writeText(text);
    setCopiedFull(true);
    toast.success(t("launcher.toast.copiedSkill"));
    window.setTimeout(() => setCopiedFull(false), 2000);
  };

  return (
    <div 
      className="relative group/launcher"
      onMouseMove={handleMouseMove}
    >
      {/* Base Glass Container */}
      <div className="absolute inset-0 rounded-[1.25rem] bg-background/80 dark:bg-background/20 backdrop-blur-3xl shadow-[0_8px_30px_rgb(0,0,0,0.04)] border border-border/60 transition-colors duration-500" />
      
      {/* Spotlight glow inside container */}
      <motion.div
        className="pointer-events-none absolute -inset-px rounded-[1.25rem] opacity-0 transition duration-500 group-hover/launcher:opacity-100"
        style={{
          background: useMotionTemplate`
            radial-gradient(
              600px circle at ${mouseX}px ${mouseY}px,
              color-mix(in oklab, var(--plasma) 5%, transparent),
              transparent 80%
            )
          `,
        }}
      />

      <div className="relative flex flex-col rounded-[1.25rem] overflow-hidden">
        
        {/* Plasma Glow behind the top left */}
        <div className="absolute top-0 left-0 h-48 w-48 -translate-x-1/3 -translate-y-1/3 rounded-full bg-plasma/10 blur-[50px] pointer-events-none" />

        {/* --- Header --- */}
        <div className="flex items-center justify-between px-5 pt-5 pb-4 md:px-6 md:pt-6 relative z-10">
          <div className="flex items-center gap-2.5">
            <div className="flex items-center justify-center">
              <Terminal className="h-4 w-4 text-plasma/80" strokeWidth={2.5} />
            </div>
            <div>
              <div className="text-[11px] font-mono uppercase tracking-[0.2em] text-muted-foreground/70 font-semibold">
                {t("launcher.title")}
              </div>
            </div>
          </div>
          <Link
            to={helpPath}
            className="group inline-flex items-center gap-1 font-mono text-[10px] font-medium text-muted-foreground/70 transition-colors hover:text-plasma focus-visible:outline-none focus-visible:text-plasma"
          >
            <span className="underline-offset-4 group-hover:underline">
              {t("launcher.viewDemo")}
            </span>
            <ArrowUpRight className="h-[10px] w-[10px] transition-transform group-hover:translate-x-[1px] group-hover:-translate-y-[1px]" />
          </Link>
        </div>

        {/* --- Main Body: Option 1 (Agent Deploy) --- */}
        <div className="relative flex flex-col gap-6 px-5 pb-6 md:px-6 md:pb-7">
          
          {/* Success Glow on copy */}
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: copied ? 1 : 0 }}
            className="absolute inset-0 ring-1 ring-inset ring-emerald-500/50 bg-emerald-500/[0.02] pointer-events-none transition-opacity duration-300 rounded-[1.25rem] rounded-b-none"
          />

          <div className="relative flex items-start gap-3.5 z-10">
            {/* Numeric Badge 1 */}
            <div className="mt-0.5 flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full bg-plasma/10 text-[11px] font-bold text-plasma ring-1 ring-inset ring-plasma/20">
              1
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="text-[15px] font-medium tracking-tight text-foreground/90">
                  <Trans
                    i18nKey="launcher.agentDeploy"
                    components={{
                      agent: <span className="font-mono text-[14px] text-plasma" />,
                    }}
                  />
                </h2>
                <span className="relative flex h-5 items-center justify-center rounded-md border border-plasma/20 bg-plasma/[0.08] px-1.5 font-mono text-[9px] uppercase tracking-[0.15em] text-plasma">
                  <span className="relative">{t("launcher.recommended")}</span>
                </span>
              </div>
              <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground/80">
                {t("launcher.agentDesc")}
              </p>
            </div>
          </div>

          {/* macOS Style Terminal Window */}
          <div className="relative overflow-hidden rounded-xl border border-zinc-800/80 bg-[#0c0c0c] shadow-2xl shadow-black/20 z-10 mt-1">
            <div className="flex h-8 items-center justify-between border-b border-zinc-800/50 bg-zinc-900/40 px-3.5">
              <div className="flex gap-1.5">
                <div className="h-2.5 w-2.5 rounded-full bg-zinc-700/80" />
                <div className="h-2.5 w-2.5 rounded-full bg-zinc-700/80" />
                <div className="h-2.5 w-2.5 rounded-full bg-zinc-700/80" />
              </div>
              <div className="font-mono text-[10px] text-zinc-500 tracking-wide">
                agent-prompt
              </div>
            </div>
            <div className="p-4 md:px-5 md:py-4 text-[12px] leading-relaxed text-zinc-300 font-mono">
              <span className="whitespace-pre-wrap break-words selection:bg-plasma/30">{agentInstruction}</span>
              <motion.span 
                animate={{ opacity: [1, 0] }} 
                transition={{ repeat: Infinity, duration: 0.8, ease: "linear" }}
                className="inline-block w-[6px] h-3.5 bg-plasma ml-1.5 align-middle"
              />
            </div>
          </div>

          {/* Buttons */}
          <div className="relative flex flex-wrap items-center gap-3 z-10 mt-1">
            <motion.button
              type="button"
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.97 }}
              onClick={copyAgentInstruction}
              className="group/btn relative inline-flex h-9 items-center justify-center gap-2 rounded-lg bg-plasma px-5 text-[13px] font-semibold text-white shadow-sm shadow-plasma/20 overflow-hidden transition-all hover:shadow-md hover:shadow-plasma/30"
            >
              <div className="absolute inset-0 -translate-x-[150%] bg-gradient-to-r from-transparent via-white/20 to-transparent transition-transform duration-700 ease-in-out group-hover/btn:translate-x-[150%] pointer-events-none" />
              {copied ? <Check className="h-3.5 w-3.5" /> : <Clipboard className="h-3.5 w-3.5" strokeWidth={2.5} />}
              {copied ? t("common.copied") : t("launcher.copyToAgent")}
            </motion.button>
            
            <button
              type="button"
              onClick={copyFullSkill}
              className="inline-flex h-9 items-center justify-center rounded-lg border border-border/80 bg-background/50 hover:bg-muted px-4 font-mono text-[11px] font-medium text-foreground/80 transition-colors shadow-sm"
            >
              {copiedFull ? t("common.copied") : t("launcher.copySkillMd")}
            </button>
          </div>
        </div>

        {/* --- Footer: Option 2 (Upload Deploy) --- */}
        <Link
          to="/dashboard"
          className="group/upload relative flex items-center justify-between border-t border-border/50 bg-muted/20 px-5 py-4 md:px-6 transition-all duration-300 hover:bg-muted/40"
        >
          <div className="flex items-center gap-3.5 transition-opacity duration-300 group-hover/upload:opacity-100">
            {/* Numeric Badge 2 */}
            <div className="flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full bg-background text-[11px] font-bold text-muted-foreground ring-1 ring-inset ring-border/50 shadow-sm transition-colors duration-300 group-hover/upload:text-foreground">
              2
            </div>
            <div>
              <h2 className="text-[13px] font-medium tracking-tight text-muted-foreground transition-colors group-hover/upload:text-foreground">
                {t("launcher.uploadDeploy")}
              </h2>
            </div>
          </div>
          
          <div className="flex items-center gap-1.5 opacity-0 -translate-x-2 transition-all duration-300 group-hover/upload:opacity-100 group-hover/upload:translate-x-0">
            <span className="text-[11px] font-medium text-muted-foreground">{t("launcher.enterUpload")}</span>
            <ArrowUpRight className="h-3.5 w-3.5 text-muted-foreground" />
          </div>
        </Link>
      </div>
    </div>
  );
}

export function HeroBadges() {
  const { t } = useTranslation();
  const items = [
    t("launcher.heroBadge.freeHosting"),
    t("launcher.heroBadge.autoDomain"),
    t("launcher.heroBadge.globalCdn"),
  ];
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 font-mono text-[11px] text-muted-foreground/60">
      {items.map((label, index) => (
        <div key={label} className="flex items-center gap-3">
          {index > 0 && <span className="h-1 w-1 rounded-full bg-border/80" />}
          <span className="tracking-wide">{label}</span>
        </div>
      ))}
    </div>
  );
}
