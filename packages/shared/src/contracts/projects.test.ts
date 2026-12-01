import { ERROR_STATUS } from "../errors.js";
import { loginSchema, passwordResetSendEmailSchema, registerSendEmailSchema } from "./auth.js";
import { customSubdomainSchema, rollbackDeploymentSchema } from "./projects.js";

function assertEqual(actual: unknown, expected: unknown, message: string) {
  if (actual !== expected) {
    throw new Error(`${message}: expected ${String(expected)}, got ${String(actual)}`);
  }
}

assertEqual(customSubdomainSchema.safeParse("my-project").success, true, "valid subdomain");
assertEqual(customSubdomainSchema.safeParse("ab").success, false, "too short subdomain");
assertEqual(customSubdomainSchema.safeParse("-bad").success, false, "leading dash subdomain");
assertEqual(customSubdomainSchema.safeParse("bad-").success, false, "trailing dash subdomain");
assertEqual(customSubdomainSchema.safeParse("BadName").success, false, "uppercase subdomain");

assertEqual(
  rollbackDeploymentSchema.safeParse({ target_deployment_id: "d_01h" }).success,
  true,
  "rollback target field",
);
assertEqual(
  rollbackDeploymentSchema.safeParse({ deployment_id: "d_01h" }).success,
  false,
  "legacy rollback field",
);

assertEqual(
  passwordResetSendEmailSchema.safeParse({
    email: "demo@example.com",
    turnstile_token: "mock",
  }).success,
  true,
  "password reset email schema",
);
assertEqual(registerSendEmailSchema.safeParse({}).success, false, "legacy register send schema");
assertEqual(
  loginSchema.safeParse({ account: "demo@example.com", password: "password123" }).success,
  true,
  "login schema",
);

assertEqual(ERROR_STATUS.DEPLOYMENT_STATE_INVALID, 409, "deployment state invalid status");
assertEqual(ERROR_STATUS.MAINTENANCE_MODE, 503, "maintenance mode status");

console.log("project contracts ok");
