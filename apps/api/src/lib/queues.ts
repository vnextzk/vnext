import type { DeployQueueMessage, Env, MaintenanceQueueMessage } from "../types.js";

const DEFAULT_LARGE_DEPLOY_THRESHOLD_BYTES = 20 * 1024 * 1024;

export function deployQueue(
  env: Env,
  input: { plan?: string; fileSize?: number | null },
): Queue<DeployQueueMessage> {
  if (isLargeDeploy(env, input.fileSize)) {
    return env.DEPLOY_LARGE_QUEUE ?? env.DEPLOY_QUEUE;
  }
  if (input.plan === "pro") {
    return env.DEPLOY_PRO_QUEUE ?? env.DEPLOY_QUEUE;
  }
  return env.DEPLOY_QUEUE;
}

export function routeMaintenanceQueue(env: Env): Queue<MaintenanceQueueMessage> {
  return env.ROUTE_MAINTENANCE_QUEUE ?? env.MAINTENANCE_QUEUE;
}

export function assetMaintenanceQueue(env: Env): Queue<MaintenanceQueueMessage> {
  return env.ASSET_MAINTENANCE_QUEUE ?? env.MAINTENANCE_QUEUE;
}

function isLargeDeploy(env: Env, fileSize: number | null | undefined) {
  if (!fileSize) {
    return false;
  }
  return fileSize >= largeDeployThresholdBytes(env);
}

function largeDeployThresholdBytes(env: Env) {
  const parsed = Number(env.LARGE_DEPLOY_THRESHOLD_BYTES ?? "");
  return Number.isInteger(parsed) && parsed > 0 ? parsed : DEFAULT_LARGE_DEPLOY_THRESHOLD_BYTES;
}
