import { PlansPage } from "@/features/plans";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/plans/")({
  component: PlansPage,
});
