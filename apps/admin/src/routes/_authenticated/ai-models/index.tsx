import { AiModelsPage } from "@/features/ai-models";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/ai-models/")({
  component: AiModelsPage,
});
