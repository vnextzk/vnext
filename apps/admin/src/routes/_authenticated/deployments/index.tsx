import { DeploymentsPage } from "@/features/deployments";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/deployments/")({
  component: DeploymentsPage,
});
