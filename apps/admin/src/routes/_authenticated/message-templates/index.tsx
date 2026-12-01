import { MessageTemplatesPage } from "@/features/message-templates";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/message-templates/")({
  component: MessageTemplatesPage,
});
