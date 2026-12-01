import { z } from "zod";

export const TERMS_VERSION = "v1.0.0";

export const powSolutionSchema = z.object({
  challenge_id: z.string().min(1),
  nonce: z.string().min(16).max(128),
  difficulty: z.number().int().min(1).max(6),
  expires_at: z.string().datetime(),
  answer: z.number().int().min(0).max(10_000_000),
  signature: z.string().min(32).max(256),
});

export const registerStartSchema = z.object({
  password: z.string().min(8).max(128),
  email: z.string().email().max(255),
  agreed_terms: z.boolean().optional(),
  agreed_terms_version: z.string().max(32).optional(),
  turnstile_token: z.string().min(1).optional(),
  pow: powSolutionSchema.optional(),
});

export const registerCompleteSchema = z.object({
  registration_id: z.string().min(1),
  email_code: z.string().length(6),
});

export const loginSchema = z.object({
  account: z.string().min(1).max(255),
  password: z.string().min(1).max(128),
});

export const passwordResetSendEmailSchema = z.object({
  email: z.string().email().max(255),
  turnstile_token: z.string().min(1).optional(),
  pow: powSolutionSchema.optional(),
});

export const passwordResetCompleteSchema = z.object({
  email: z.string().email().max(255),
  email_code: z.string().length(6),
  new_password: z.string().min(8).max(128),
});

export const redeemCodeSchema = z.object({
  code: z
    .string()
    .min(4)
    .max(64)
    .regex(/^[A-Za-z0-9_-]+$/),
});

export const registerSendEmailSchema = z.never();
