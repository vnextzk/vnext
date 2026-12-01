import {
  Brain,
  Command,
  CreditCard,
  FolderKanban,
  History,
  LayoutDashboard,
  Mail,
  Megaphone,
  Receipt,
  Rocket,
  Settings,
  ShieldAlert,
  Tags,
  Ticket,
  Users,
  Wallet,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { type SidebarData } from "../types";

export function useSidebarData(): SidebarData {
  const { t } = useTranslation();
  return {
    user: {
      name: t("sidebar.userName"),
      email: "",
      avatar: "",
    },
    teams: [
      {
        name: t("sidebar.teamName"),
        logo: Command,
        plan: t("sidebar.teamPlan"),
      },
    ],
    navGroups: [
      {
        title: t("sidebar.group.overview"),
        items: [{ title: t("sidebar.dashboard"), url: "/", icon: LayoutDashboard }],
      },
      {
        title: t("sidebar.group.operations"),
        items: [
          { title: t("sidebar.users"), url: "/users", icon: Users },
          { title: t("sidebar.projects"), url: "/projects", icon: FolderKanban },
          { title: t("sidebar.deployments"), url: "/deployments", icon: Rocket },
          { title: t("sidebar.redeemCodes"), url: "/redeem-codes", icon: Ticket },
          { title: t("sidebar.redeemCodeUses"), url: "/redeem-code-uses", icon: Tags },
          { title: t("sidebar.orders"), url: "/orders", icon: CreditCard },
          { title: t("sidebar.paymentChannels"), url: "/payment-channels", icon: Wallet },
          { title: t("sidebar.paymentEvents"), url: "/payment-events", icon: Receipt },
          { title: t("sidebar.planEvents"), url: "/plan-events", icon: History },
          { title: t("sidebar.plans"), url: "/plans", icon: Wallet },
          { title: t("sidebar.announcements"), url: "/announcements", icon: Megaphone },
          { title: t("sidebar.messages"), url: "/messages", icon: Mail },
          { title: t("sidebar.messageTemplates"), url: "/message-templates", icon: Mail },
        ],
      },
      {
        title: t("sidebar.group.system"),
        items: [
          { title: t("sidebar.aiModels"), url: "/ai-models", icon: Brain },
          { title: t("sidebar.settings"), url: "/settings", icon: Settings },
          { title: t("sidebar.auditLogs"), url: "/audit-logs", icon: ShieldAlert },
        ],
      },
    ],
  };
}
