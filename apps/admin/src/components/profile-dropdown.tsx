import { ProfilePopover } from "@/components/profile-popover";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { useAuthStore } from "@/stores/auth-store";

export function ProfileDropdown() {
  const admin = useAuthStore((s) => s.admin);

  return (
    <ProfilePopover align="end" side="bottom">
      <Button variant="ghost" className="relative h-8 w-8 rounded-full">
        <Avatar className="h-8 w-8">
          <AvatarFallback>{admin?.username?.charAt(0).toUpperCase() || "A"}</AvatarFallback>
        </Avatar>
      </Button>
    </ProfilePopover>
  );
}
