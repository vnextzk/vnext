import { z } from "zod";

export const projectNameSchema = z.string().min(2).max(32);

export const createProjectSchema = z.object({
  name: projectNameSchema,
});

export const updateProjectSchema = z.object({
  name: projectNameSchema,
});

export const customSubdomainSchema = z
  .string()
  .min(3)
  .max(20)
  .regex(/^[a-z0-9][a-z0-9-]*[a-z0-9]$/);

export const updateCustomSubdomainSchema = z.object({
  custom_subdomain: customSubdomainSchema.nullable(),
});

export const updatePasswordSchema = z.object({
  password: z
    .string()
    .min(6, "密码至少 6 位")
    .max(128)
    .regex(/^[a-zA-Z0-9]+$/, "密码只能包含字母和数字")
    .nullable(),
});

export const createDeploymentSchema = z.object({
  source: z.enum(["web", "cli", "agent_cli"]),
  artifact_type: z.enum(["zip", "html"]).default("zip"),
  filename: z.string().min(1).max(255),
  file_size: z.number().int().positive(),
  sha256: z.string().regex(/^[a-f0-9]{64}$/i),
});

export const completeUploadSchema = z.object({}).passthrough();

export const rollbackDeploymentSchema = z.object({
  target_deployment_id: z.string().min(1),
});
