import { zValidator } from "@hono/zod-validator";
import { VnextError } from "@vnext/shared";
import type { z } from "zod";

export function jsonValidator<T extends z.ZodTypeAny>(schema: T) {
  return zValidator("json", schema, (result) => {
    if (!result.success) {
      throw new VnextError("VALIDATION_FAILED", "Invalid request body.", {
        issues: result.error.issues,
      });
    }
  });
}
