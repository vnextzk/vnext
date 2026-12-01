import { AuditLogsPage } from "@/features/audit-logs";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/audit-logs/")({
  component: AuditLogsPage,
});
