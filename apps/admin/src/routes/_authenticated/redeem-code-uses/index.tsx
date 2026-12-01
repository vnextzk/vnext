import { RedeemCodeUsesPage } from "@/features/redeem-code-uses";
import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_authenticated/redeem-code-uses/")({
  component: RedeemCodeUsesPage,
});
