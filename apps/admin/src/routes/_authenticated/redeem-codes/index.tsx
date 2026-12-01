import { RedeemCodesPage } from "@/features/redeem-codes";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/redeem-codes/")({
  component: RedeemCodesPage,
});
