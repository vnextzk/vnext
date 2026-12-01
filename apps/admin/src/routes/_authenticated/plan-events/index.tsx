import { PlanEventsPage } from "@/features/plan-events";
import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_authenticated/plan-events/")({ component: PlanEventsPage });
