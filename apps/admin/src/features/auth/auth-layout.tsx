import { Logo } from "@/assets/logo";
import { useTranslation } from "react-i18next";

type AuthLayoutProps = {
  children: React.ReactNode;
};

export function AuthLayout({ children }: AuthLayoutProps) {
  const { t } = useTranslation();

  return (
    <div className="relative flex min-h-svh items-center justify-center bg-muted/30 px-4">
      <div className="w-full max-w-sm space-y-6">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="flex items-center gap-2">
            <Logo className="h-8 w-8" />
            <span className="text-xl font-bold tracking-tight">vnext</span>
          </div>
          <p className="text-sm text-muted-foreground">{t("auth.layoutSubtitle")}</p>
        </div>
        {children}
      </div>
    </div>
  );
}
