import { PaymentChannelsPage } from "@/features/payment-channels";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/payment-channels/")({
  component: PaymentChannelsPage,
});
