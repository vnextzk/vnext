import { ConfirmDialog } from "@/components/confirm-dialog";
import { logoutAdmin } from "@/lib/auth-api";
import { useAuthStore } from "@/stores/auth-store";
import { useMutation } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

interface SignOutDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function SignOutDialog({ open, onOpenChange }: SignOutDialogProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const reset = useAuthStore((s) => s.reset);

  const mutation = useMutation({
    mutationFn: logoutAdmin,
    onSuccess: () => {
      sessionStorage.removeItem("vnext_bypass_token");
      reset();
      navigate({ to: "/sign-in" });
    },
    onError: () => {
      sessionStorage.removeItem("vnext_bypass_token");
      reset();
      navigate({ to: "/sign-in" });
    },
  });

  const handleSignOut = () => {
    mutation.mutate();
  };

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t("signOut.title")}
      desc={t("signOut.description")}
      confirmText={t("profile.signOut")}
      destructive
      handleConfirm={handleSignOut}
      className="sm:max-w-sm"
    />
  );
}
