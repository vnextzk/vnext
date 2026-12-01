import { ArrowLeft, CheckCircle2, Eye, EyeOff, Loader2, ShieldCheck, Terminal } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Nav } from "../components/nav.js";
import { SiteFooter } from "../components/site-footer.js";
import { ApiError, apiGet, apiPost } from "../lib/api.js";
import { useAuth } from "../lib/auth.js";
import { cn } from "../lib/utils.js";

const TERMS_VERSION = "v1.0.0";

async function fetchUser(
  setUser: (u: any) => void,
  navigate: (p: string) => void,
  next = "/dashboard",
) {
  const r = await fetch("/api/auth/me");
  const j = await r.json();
  if (j.ok && j.data) setUser(j.data);
  navigate(next);
}

type View = "signin" | "signup" | "reset";
type SignupStep = 1 | 2;

function Field({
  label,
  hint,
  children,
}: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="block text-xs font-medium tracking-tight text-foreground/80">{label}</span>
      {children}
      {hint ? (
        <span className="block font-mono text-[10.5px] leading-tight text-muted-foreground">
          {hint}
        </span>
      ) : null}
    </label>
  );
}

const inputCls =
  "w-full h-10 rounded-md border border-input bg-background/60 px-3 text-sm text-foreground placeholder:text-muted-foreground/60 transition focus-ring-tight";

type PowChallenge = {
  challenge_id: string;
  nonce: string;
  difficulty: number;
  expires_at: string;
  signature: string;
};

type PowSolution = PowChallenge & { answer: number };

function PasswordInput({
  value,
  onChange,
  placeholder,
}: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  const { t } = useTranslation();
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input
        type={show ? "text" : "password"}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={cn(inputCls, "pr-10 font-mono tracking-tight")}
      />
      <button
        type="button"
        onClick={() => setShow((s) => !s)}
        className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground"
        aria-label={show ? t("auth.hidePassword") : t("auth.showPassword")}
      >
        {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  );
}

function StrengthMeter({ value }: { value: string }) {
  const { t } = useTranslation();
  const score = useMemo(() => {
    let s = 0;
    if (value.length >= 8) s++;
    if (/[A-Z]/.test(value)) s++;
    if (/[0-9]/.test(value)) s++;
    if (/[^A-Za-z0-9]/.test(value)) s++;
    return s;
  }, [value]);
  const labels = [
    t("auth.strength.notEntered"),
    t("auth.strength.weak"),
    t("auth.strength.fair"),
    t("auth.strength.good"),
    t("auth.strength.strong"),
  ];
  return (
    <div className="flex items-center gap-2 pt-1">
      <div className="flex gap-1">
        {[0, 1, 2, 3].map((i) => (
          <span
            key={i}
            className={cn(
              "h-1.5 w-6 rounded-full transition-all",
              i < score ? "bg-plasma" : "bg-border",
            )}
          />
        ))}
      </div>
      <span className="font-mono text-[10.5px] text-muted-foreground">
        {t("auth.strength.label", { level: labels[score] })}
      </span>
    </div>
  );
}

function SecurityCheckStatus({ active }: { active: boolean }) {
  const { t } = useTranslation();
  return (
    <div className="flex items-center gap-3 rounded-md border border-dashed border-border bg-muted/40 px-4 py-3">
      <div className="relative h-6 w-6">
        {active ? (
          <div className="absolute inset-0 animate-spin rounded-full border-2 border-plasma/30 border-t-plasma" />
        ) : (
          <ShieldCheck className="h-6 w-6 text-plasma" />
        )}
      </div>
      <div className="flex-1">
        <p className="text-xs font-medium text-foreground">
          {active ? t("auth.securityVerifying") : t("auth.securityAutoVerify")}
        </p>
        <p className="font-mono text-[10.5px] text-muted-foreground">
          LOCAL · PROOF OF WORK · NO CAPTCHA
        </p>
      </div>
      <ShieldCheck className="h-4 w-4 text-plasma" />
    </div>
  );
}

async function solveProofOfWork(): Promise<PowSolution> {
  const challenge = await apiGet<PowChallenge>("/api/auth/pow/challenge");
  for (let answer = 0; answer <= 10_000_000; answer += 1) {
    const digest = await sha256Hex(`${challenge.nonce}:${answer}`);
    if (digest.startsWith("0".repeat(challenge.difficulty))) {
      return { ...challenge, answer };
    }
  }
  throw new Error("安全验证计算失败，请重试。");
}

async function sha256Hex(value: string) {
  const data = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function SignupView() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { setUser } = useAuth();
  const [step, setStep] = useState<SignupStep>(1);
  const [loading, setLoading] = useState(false);
  const [form, setForm] = useState({ email: "", password: "", confirm: "" });
  const [agreedTerms, setAgreedTerms] = useState(false);
  const [registrationId, setRegistrationId] = useState("");
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const goStep2 = async () => {
    if (!form.email) {
      toast.error(t("auth.toast.emailRequired"));
      return;
    }
    if (form.password.length < 8) {
      toast.error(t("auth.toast.passwordMin8"));
      return;
    }
    if (form.password !== form.confirm) {
      toast.error(t("auth.toast.passwordMismatch"));
      return;
    }
    if (!agreedTerms) {
      toast.error(t("auth.toast.agreeTermsRequired"));
      return;
    }
    setLoading(true);
    try {
      const pow = await solveProofOfWork();
      const data = await apiPost<{ registration_id: string; cooldown_seconds: number }>(
        "/api/auth/register/start",
        {
          email: form.email,
          password: form.password,
          agreed_terms: true,
          agreed_terms_version: TERMS_VERSION,
          pow,
        },
      );
      setRegistrationId(data.registration_id);
      setStep(2);
      toast.success(t("auth.toast.codeSent"));
    } catch (err: unknown) {
      if (err instanceof ApiError && typeof err.details.retry_after_seconds === "number") {
        setCooldown(err.details.retry_after_seconds);
      }
      toast.error(err instanceof Error ? err.message : t("auth.toast.sendFailed"));
    } finally {
      setLoading(false);
    }
  };

  if (step === 1) {
    return (
      <div className="space-y-5">
        <StepHeader
          index={1}
          total={2}
          title={t("auth.fillBasic")}
          subtitle={t("auth.stepIdentity")}
        />
        <Field label={t("auth.email")}>
          <input
            type="email"
            className={inputCls}
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            placeholder={t("auth.emailPlaceholder")}
          />
        </Field>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label={t("auth.loginPassword")}>
            <PasswordInput
              value={form.password}
              onChange={(v) => setForm({ ...form, password: v })}
              placeholder="••••••••"
            />
          </Field>
          <Field label={t("auth.confirmPassword")}>
            <PasswordInput
              value={form.confirm}
              onChange={(v) => setForm({ ...form, confirm: v })}
              placeholder="••••••••"
            />
          </Field>
        </div>
        <StrengthMeter value={form.password} />
        <label className="flex items-start gap-2 rounded-lg border border-border bg-background/35 p-3 text-xs leading-5 text-muted-foreground">
          <input
            type="checkbox"
            checked={agreedTerms}
            onChange={(event) => setAgreedTerms(event.target.checked)}
            className="mt-1 h-4 w-4 shrink-0 rounded border-border accent-plasma"
          />
          <span>
            {t("auth.agreeTerms")}
            <Link className="mx-1 text-plasma hover:underline" to="/terms" target="_blank">
              {t("auth.termsLink")}
            </Link>
            {t("auth.and")}
            <Link className="mx-1 text-plasma hover:underline" to="/privacy" target="_blank">
              {t("auth.privacyLink")}
            </Link>
          </span>
        </label>
        <SecurityCheckStatus active={loading} />
        <PrimaryButton onClick={goStep2} loading={loading} disabled={cooldown > 0}>
          {cooldown > 0 ? t("auth.waitCooldown", { seconds: cooldown }) : t("auth.continue")}
        </PrimaryButton>
        {/*<MonoBanner>[系统提示] CLI Token 与账号初始化将在 Step 2 邮箱验证完成后完全确立。</MonoBanner>*/}
      </div>
    );
  }

  return (
    <Step2Verification
      email={form.email}
      registrationId={registrationId}
      onBack={() => setStep(1)}
      onSuccess={() => fetchUser(setUser, navigate)}
    />
  );
}

function Step2Verification({
  email,
  registrationId,
  onBack,
  onSuccess,
}: {
  email: string;
  registrationId: string;
  onBack: () => void;
  onSuccess: () => void;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [code, setCode] = useState<string[]>(Array(6).fill(""));
  const [seconds, setSeconds] = useState(59);
  const [verifying, setVerifying] = useState(false);
  const refs = useRef<Array<HTMLInputElement | null>>([]);

  useEffect(() => {
    if (seconds <= 0) return;
    const t = setTimeout(() => setSeconds((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [seconds]);

  const setDigit = (i: number, v: string) => {
    const ch = v.replace(/\D/g, "").slice(-1);
    const next = [...code];
    next[i] = ch;
    setCode(next);
    if (ch && i < 5) refs.current[i + 1]?.focus();
  };

  const onKey = (i: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Backspace" && !code[i] && i > 0) refs.current[i - 1]?.focus();
  };

  const submit = async () => {
    if (code.some((c) => !c)) {
      toast.error(t("auth.toast.codeIncomplete"));
      return;
    }
    setVerifying(true);
    try {
      const data = await apiPost<{
        user: { id: string; username: string; plan: string };
        cli_token: string;
      }>("/api/auth/register/complete", {
        registration_id: registrationId,
        email_code: code.join(""),
      });
      toast.success(t("auth.toast.accountActivated"));
      onSuccess();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : t("auth.toast.verifyFailed"));
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div className="space-y-5">
      <StepHeader
        index={2}
        total={2}
        title={t("auth.emailVerification")}
        subtitle={t("auth.stepVerification")}
      />
      <div className="rounded-md border border-plasma/25 bg-plasma/5 px-4 py-3 text-xs text-foreground animate-in fade-in slide-in-from-top-1">
        <p>
          {t("auth.codeSentTo")}{" "}
          <span className="font-mono text-plasma">{email || "you@example.com"}</span>
        </p>
      </div>
      <div className="space-y-2">
        <p className="text-xs font-medium text-foreground/80">{t("auth.6digitCode")}</p>
        <div
          className="flex gap-2"
          onPaste={(e) => {
            const pasted = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
            if (!pasted) return;
            e.preventDefault();
            const next = Array(6).fill("");
            for (let i = 0; i < pasted.length; i++) next[i] = pasted[i];
            setCode(next);
            const focusIdx = Math.min(pasted.length, 5);
            refs.current[focusIdx]?.focus();
          }}
        >
          {code.map((v, i) => (
            <input
              key={i}
              ref={(el) => {
                refs.current[i] = el;
              }}
              value={v}
              inputMode="numeric"
              maxLength={1}
              onChange={(e) => setDigit(i, e.target.value)}
              onKeyDown={(e) => onKey(i, e)}
              className="h-12 w-full flex-1 rounded-md border border-input bg-background/60 text-center font-mono text-lg text-foreground transition focus-ring-tight"
            />
          ))}
        </div>
        <p className="font-mono text-[11px] text-muted-foreground">
          {seconds > 0
            ? `${t("auth.codeSent")} (${t("auth.resendAfter", { count: String(seconds).padStart(2, "0") })})`
            : t("auth.codeExpiredResend")}
        </p>
      </div>
      <PrimaryButton onClick={submit} loading={verifying}>
        {t("auth.verifyAndActivate")}
      </PrimaryButton>
      <button
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-xs text-muted-foreground transition hover:text-foreground"
      >
        <ArrowLeft className="h-3 w-3" />
        {t("auth.backToEdit")}
      </button>
    </div>
  );
}

function SigninView() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { setUser } = useAuth();
  const [email, setEmail] = useState("");
  const [pw, setPw] = useState("");
  const [loading, setLoading] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const login = async () => {
    if (!email) {
      toast.error(t("auth.enterEmail"));
      return;
    }
    if (!pw) {
      toast.error(t("auth.enterPassword"));
      return;
    }
    setLoading(true);
    try {
      await apiPost("/api/auth/login", { account: email, password: pw });
      fetchUser(setUser, navigate, safeNext(searchParams.get("next")));
    } catch (err: unknown) {
      if (err instanceof ApiError && typeof err.details.retry_after_seconds === "number") {
        setCooldown(err.details.retry_after_seconds);
      }
      toast.error(err instanceof Error ? err.message : t("auth.toast.loginFailed"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="space-y-5">
        <SectionHeader title={t("auth.credentialEntry")} tag={t("auth.credentialTag")} />
        <Field label={t("auth.email")}>
          <input
            type="email"
            className={inputCls}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
          />
        </Field>
        <Field label={t("auth.loginPassword")}>
          <PasswordInput value={pw} onChange={setPw} placeholder="••••••••" />
        </Field>
        <div className="flex items-center justify-between">
          <PrimaryButton
            onClick={login}
            loading={loading}
            disabled={cooldown > 0}
            className="flex-1"
          >
            {cooldown > 0 ? t("auth.waitCooldown", { seconds: cooldown }) : t("auth.enterConsole")}
          </PrimaryButton>
        </div>
        <div className="flex justify-end">
          <Link
            className="text-xs text-muted-foreground transition hover:text-foreground"
            to="/login?view=reset"
          >
            {t("auth.forgotPassword")}
          </Link>
        </div>
      </div>
      <div className="relative">
        <div className="h-px w-full bg-rule" />
        <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 bg-card px-3 font-mono text-[10.5px] tracking-wider text-muted-foreground">
          {t("auth.orQuickLogin")}
        </span>
      </div>
      <div className="space-y-2.5">
        <OAuthForm
          action="/api/auth/oauth/github/start"
          label={t("auth.loginWithGithub")}
          icon={<GithubIcon />}
        />
        <OAuthForm
          action="/api/auth/oauth/google/start"
          label={t("auth.loginWithGoogle")}
          icon={<GoogleIcon />}
        />
      </div>
    </div>
  );
}

function PasswordResetView() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [step, setStep] = useState<1 | 2>(1);
  const [email, setEmail] = useState("");
  const [code, setCode] = useState<string[]>(Array(6).fill(""));
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const refs = useRef<Array<HTMLInputElement | null>>([]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((value) => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const sendResetEmail = async () => {
    if (!email) {
      toast.error(t("auth.toast.emailRequired"));
      return;
    }
    setLoading(true);
    try {
      const pow = await solveProofOfWork();
      const result = await apiPost<{ cooldown_seconds: number }>(
        "/api/auth/password-reset/send-email",
        {
          email,
          pow,
        },
      );
      setCooldown(result.cooldown_seconds);
      setStep(2);
      toast.success(t("auth.codeSent"));
    } catch (err: unknown) {
      if (err instanceof ApiError && typeof err.details.retry_after_seconds === "number") {
        setCooldown(err.details.retry_after_seconds);
      }
      toast.error(err instanceof Error ? err.message : t("auth.toast.sendFailed"));
    } finally {
      setLoading(false);
    }
  };

  const setDigit = (index: number, value: string) => {
    const digit = value.replace(/\D/g, "").slice(-1);
    const next = [...code];
    next[index] = digit;
    setCode(next);
    if (digit && index < 5) refs.current[index + 1]?.focus();
  };

  const onKey = (index: number, event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Backspace" && !code[index] && index > 0) {
      refs.current[index - 1]?.focus();
    }
  };

  const completeReset = async () => {
    if (code.some((item) => !item)) {
      toast.error(t("auth.toast.codeIncomplete"));
      return;
    }
    if (password.length < 8) {
      toast.error(t("auth.toast.newPasswordMin8"));
      return;
    }
    if (password !== confirm) {
      toast.error(t("auth.toast.passwordMismatch"));
      return;
    }
    setLoading(true);
    try {
      await apiPost("/api/auth/password-reset/complete", {
        email,
        email_code: code.join(""),
        new_password: password,
      });
      toast.success(t("auth.toast.passwordResetDone"));
      navigate("/login", { replace: true });
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : t("auth.toast.resetFailed"));
    } finally {
      setLoading(false);
    }
  };

  if (step === 1) {
    return (
      <div className="space-y-5">
        <SectionHeader title={t("auth.passwordReset")} tag={t("auth.passwordResetTag")} />
        <Field label={t("auth.email")} hint={t("auth.resetEmailHint")}>
          <input
            type="email"
            className={inputCls}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="you@example.com"
          />
        </Field>
        <SecurityCheckStatus active={loading} />
        <PrimaryButton onClick={sendResetEmail} loading={loading} disabled={cooldown > 0}>
          {cooldown > 0 ? t("auth.waitCooldown", { seconds: cooldown }) : t("auth.sendCode")}
        </PrimaryButton>
        <Link
          to="/login"
          className="inline-flex items-center gap-1.5 text-xs text-muted-foreground transition hover:text-foreground"
        >
          <ArrowLeft className="h-3 w-3" />
          {t("auth.backToLogin")}
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <SectionHeader title={t("auth.setNewPassword")} tag={t("auth.verifyAndResetTag")} />
      <div className="rounded-md border border-plasma/25 bg-plasma/5 px-4 py-3 text-xs text-foreground">
        {t("auth.codeSentToEmail")} <span className="font-mono text-plasma">{email}</span>
      </div>
      <div className="space-y-2">
        <p className="text-xs font-medium text-foreground/80">{t("auth.6digitCode")}</p>
        <div
          className="flex gap-2"
          onPaste={(event) => {
            const pasted = event.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
            if (!pasted) return;
            event.preventDefault();
            const next = Array(6).fill("");
            for (let index = 0; index < pasted.length; index += 1) next[index] = pasted[index];
            setCode(next);
            refs.current[Math.min(pasted.length, 5)]?.focus();
          }}
        >
          {code.map((value, index) => (
            <input
              key={index}
              ref={(element) => {
                refs.current[index] = element;
              }}
              value={value}
              inputMode="numeric"
              maxLength={1}
              onChange={(event) => setDigit(index, event.target.value)}
              onKeyDown={(event) => onKey(index, event)}
              className="h-12 w-full flex-1 rounded-md border border-input bg-background/60 text-center font-mono text-lg text-foreground transition focus-ring-tight"
            />
          ))}
        </div>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label={t("auth.newPassword")}>
          <PasswordInput value={password} onChange={setPassword} placeholder="••••••••" />
        </Field>
        <Field label={t("auth.confirmNewPassword")}>
          <PasswordInput value={confirm} onChange={setConfirm} placeholder="••••••••" />
        </Field>
      </div>
      <StrengthMeter value={password} />
      <PrimaryButton onClick={completeReset} loading={loading}>
        {t("auth.resetPassword")}
      </PrimaryButton>
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => setStep(1)}
          className="inline-flex items-center gap-1.5 text-xs text-muted-foreground transition hover:text-foreground"
        >
          <ArrowLeft className="h-3 w-3" />
          {t("auth.changeEmail")}
        </button>
        <button
          type="button"
          onClick={sendResetEmail}
          disabled={loading || cooldown > 0}
          className="text-xs text-muted-foreground transition hover:text-foreground disabled:opacity-50"
        >
          {cooldown > 0 ? t("auth.resendAfter", { count: cooldown }) : t("auth.resend")}
        </button>
      </div>
    </div>
  );
}

function OAuthForm({
  action,
  label,
  icon,
}: { action: string; label: string; icon: React.ReactNode }) {
  return (
    <form action={action} method="get" className="block">
      <button
        type="submit"
        className="group relative flex h-11 w-full items-center justify-center gap-3 overflow-hidden rounded-md border border-border bg-background/60 px-4 text-sm font-medium text-foreground transition hover:border-plasma/60 hover:bg-accent/60"
      >
        <span className="absolute left-3 inline-flex h-6 w-6 items-center justify-center">
          {icon}
        </span>
        <span>{label}</span>
      </button>
    </form>
  );
}

function StepHeader({
  index,
  total,
  title,
  subtitle,
}: { index: number; total: number; title: string; subtitle: string }) {
  const { t } = useTranslation();
  return (
    <div className="flex items-end justify-between border-b border-rule pb-3">
      <div>
        <p className="font-mono text-[10.5px] tracking-wider text-plasma">{subtitle}</p>
        <h3 className="text-base font-semibold tracking-tight text-foreground">
          {t("auth.stepFormat", { step: index === 1 ? t("auth.step1") : t("auth.step2"), title })}
        </h3>
      </div>
      <span className="font-mono text-[10.5px] text-muted-foreground">
        {t("auth.stepCounter", { index, total })}
      </span>
    </div>
  );
}

function SectionHeader({ title, tag }: { title: string; tag: string }) {
  return (
    <div className="flex items-end justify-between border-b border-rule pb-2.5">
      <h3 className="text-sm font-semibold tracking-tight text-foreground">{title}</h3>
      <span className="font-mono text-[10.5px] tracking-wider text-muted-foreground">{tag}</span>
    </div>
  );
}

function PrimaryButton({
  children,
  onClick,
  loading,
  disabled,
  className,
}: {
  children: React.ReactNode;
  onClick?: () => void;
  loading?: boolean;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled || loading}
      className={cn(
        "relative inline-flex h-10 w-full items-center justify-center gap-2 rounded-md bg-plasma px-4 text-sm font-medium text-white shadow-[inset_0_1px_0_0_rgb(255_255_255/0.18),0_8px_24px_-8px_rgba(0,0,0,0.3)] transition-all duration-[220ms] ease-[cubic-bezier(0.16,1,0.3,1)] hover:-translate-y-[1px] hover:shadow-[inset_0_1px_0_0_rgb(255_255_255/0.18),0_14px_36px_-8px_rgba(0,0,0,0.45)] active:translate-y-0 active:scale-[.985] disabled:opacity-70",
        className,
      )}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
      <span>{children}</span>
    </button>
  );
}

function MonoBanner({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-2 rounded-md border border-rule bg-muted/40 px-3 py-2 font-mono text-[10.5px] leading-relaxed text-muted-foreground">
      <Terminal className="mt-0.5 h-3 w-3 shrink-0 text-plasma" />
      <p>{children}</p>
    </div>
  );
}

function GithubIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current">
      <path d="M12 .5C5.73.5.5 5.73.5 12c0 5.08 3.29 9.39 7.86 10.91.58.1.79-.25.79-.56v-2c-3.2.7-3.87-1.54-3.87-1.54-.52-1.33-1.28-1.69-1.28-1.69-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.2 1.77 1.2 1.03 1.77 2.71 1.26 3.37.96.1-.75.4-1.26.73-1.55-2.55-.29-5.24-1.28-5.24-5.7 0-1.26.45-2.29 1.19-3.1-.12-.29-.52-1.47.11-3.06 0 0 .97-.31 3.18 1.18a11 11 0 0 1 5.79 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.77.12 3.06.74.81 1.19 1.84 1.19 3.1 0 4.43-2.7 5.4-5.26 5.69.41.35.78 1.04.78 2.1v3.11c0 .31.21.66.8.55A11.51 11.51 0 0 0 23.5 12C23.5 5.73 18.27.5 12 .5z" />
    </svg>
  );
}

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4">
      <path
        fill="#EA4335"
        d="M12 10.2v3.9h5.5c-.24 1.5-1.7 4.4-5.5 4.4-3.3 0-6-2.75-6-6.15S8.7 6.2 12 6.2c1.88 0 3.13.8 3.85 1.5l2.62-2.52C16.78 3.65 14.6 2.7 12 2.7 6.85 2.7 2.7 6.85 2.7 12s4.15 9.3 9.3 9.3c5.36 0 8.92-3.77 8.92-9.08 0-.6-.06-1.07-.15-1.53H12z"
      />
    </svg>
  );
}

export function AuthPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user, loading } = useAuth();
  const next = safeNext(searchParams.get("next"));
  const view: View =
    searchParams.get("view") === "signup"
      ? "signup"
      : searchParams.get("view") === "reset"
        ? "reset"
        : "signin";

  useEffect(() => {
    if (!loading && user) navigate(next, { replace: true });
  }, [user, loading, navigate, next]);

  if (loading) return null;
  if (user) return null;

  return (
    <div className="min-h-screen bg-background text-foreground relative">
      <div className="fixed inset-0 bg-microdots pointer-events-none" />
      <div className="fixed inset-0 cockpit-vignette pointer-events-none" />

      <div className="relative flex min-h-screen flex-col">
        <Nav hideNavItems={view === "reset" ? "signin" : view} />

        <section className="mx-auto w-full max-w-7xl flex-1 flex flex-col justify-center px-6 py-8">
          <Link
            to="/"
            className="inline-flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground hover:text-foreground transition mb-6 lg:mb-8 group w-fit"
          >
            <ArrowLeft className="h-3 w-3 transition-transform group-hover:-translate-x-0.5" />
            <span className="h-px w-8 bg-border" />
            <span>{t("common.back")}</span>
          </Link>

          <div className="lg:grid lg:grid-cols-[1.2fr_1fr] lg:gap-16 xl:gap-24 items-center">
            <div className="hidden lg:block space-y-8 animate-in fade-in slide-in-from-left-4 duration-700 pr-8">
              <div>
                <h1 className="text-4xl xl:text-5xl font-bold tracking-tight mb-4 text-foreground leading-[1.1]">
                  {t("auth.marketingTitle", "Deploy your next great idea.")}
                </h1>
                <p className="text-lg text-muted-foreground">
                  {t("auth.marketingSubtitle", "Join developers building the future of the web.")}
                </p>
              </div>

              <div className="space-y-4 pt-4">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="flex items-center gap-3">
                    <CheckCircle2 className="h-5 w-5 text-plasma shrink-0" />
                    <span className="text-foreground/90 font-medium text-base">
                      {t(`auth.feature${i}`)}
                    </span>
                  </div>
                ))}
              </div>

              <div className="pt-8 border-t border-border/40">
                <div className="flex items-center gap-3">
                  <div className="h-8 w-8 rounded-full bg-plasma/10 flex items-center justify-center">
                    <Terminal className="h-4 w-4 text-plasma" />
                  </div>
                  <div>
                    <p className="text-sm font-medium text-foreground">{t("common.brand", "Vnext")}</p>
                    <p className="text-xs text-muted-foreground font-mono">AGENT-READY PLATFORM</p>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex justify-center lg:justify-end w-full">
              <div className="w-full max-w-md">
                <div className="tactile-elevated rounded-2xl p-6 sm:p-7 animate-in fade-in slide-in-from-bottom-4 lg:slide-in-from-right-4 duration-500 delay-150 fill-mode-both">
                  {view === "signin" ? (
                    <SigninView />
                  ) : view === "signup" ? (
                    <SignupView />
                  ) : (
                    <PasswordResetView />
                  )}
                </div>

                <p className="mt-6 text-center font-mono text-[10.5px] text-muted-foreground animate-in fade-in duration-500 delay-300 fill-mode-both">
                  {t("auth.termsByline")}
                </p>
              </div>
            </div>
          </div>
        </section>

        <SiteFooter />
      </div>
    </div>
  );
}

function safeNext(value: string | null) {
  return value?.startsWith("/") && !value.startsWith("//") ? value : "/dashboard";
}
