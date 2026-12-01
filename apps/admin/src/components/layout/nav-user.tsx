import { ProfilePopover } from "@/components/profile-popover";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem } from "@/components/ui/sidebar";
import { useAuthStore } from "@/stores/auth-store";
import { useTranslation } from "react-i18next";

export function NavUser() {
  const admin = useAuthStore((s) => s.admin);
  const { t } = useTranslation();

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <ProfilePopover align="end" side="right" sideOffset={4} showFullInfo>
          <SidebarMenuButton
            size="lg"
            className="data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground"
          >
            <Avatar className="h-8 w-8 rounded-lg">
              <AvatarFallback className="rounded-lg">
                {admin?.username?.charAt(0).toUpperCase() || "A"}
              </AvatarFallback>
            </Avatar>
            <div className="grid flex-1 text-start text-sm leading-tight">
              <span className="truncate font-semibold">
                {admin?.username || t("sidebar.userName")}
              </span>
            </div>
          </SidebarMenuButton>
        </ProfilePopover>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
