import { SignOutDialog } from "@/components/sign-out-dialog";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import useDialogState from "@/hooks/use-dialog-state";
import { useAuthStore } from "@/stores/auth-store";
import { LogOut } from "lucide-react";
import * as React from "react";
import { useTranslation } from "react-i18next";

type ProfilePopoverProps = {
  children: React.ReactNode;
  align?: "start" | "center" | "end";
  side?: "top" | "right" | "bottom" | "left";
  sideOffset?: number;
  showFullInfo?: boolean;
};

export function ProfilePopover({
  children,
  align = "end",
  side = "bottom",
  sideOffset = 4,
  showFullInfo = false,
}: ProfilePopoverProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useDialogState();
  const admin = useAuthStore((s) => s.admin);

  return (
    <>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
        <DropdownMenuContent
          className="w-56 rounded-lg"
          align={align}
          side={side}
          sideOffset={sideOffset}
        >
          <DropdownMenuLabel className="p-0 font-normal">
            <div className="flex items-center gap-2 px-1 py-1.5 text-start text-sm">
              <Avatar className="h-8 w-8 rounded-lg">
                <AvatarFallback className="rounded-lg">
                  {admin?.username?.charAt(0).toUpperCase() || "A"}
                </AvatarFallback>
              </Avatar>
              <div className="grid flex-1 text-start text-sm leading-tight">
                <span className="truncate font-semibold">
                  {admin?.username || t("profile.adminFallback")}
                </span>
                {showFullInfo && admin?.id && (
                  <span className="truncate text-xs text-muted-foreground">{admin.id}</span>
                )}
              </div>
            </div>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => setOpen(true)}>
            <LogOut />
            {t("profile.signOut")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <SignOutDialog open={!!open} onOpenChange={setOpen} />
    </>
  );
}
