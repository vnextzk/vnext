import { PaymentEventsPage } from "@/features/payment-events";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/payment-events/")({
  validateSearch: (search: Record<string, unknown>) => ({
    order_id: typeof search.order_id === "string" ? search.order_id : undefined,
  }),
  component: PaymentEventsPage,
});
