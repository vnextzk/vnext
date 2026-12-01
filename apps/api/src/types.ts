import type { PlanEntitlements } from "@vnext/shared";

export type Env = {
  DB: D1Database;
  TEMP_BUCKET: R2Bucket;
  ASSETS_BUCKET: R2Bucket;
  ROUTES: KVNamespace;
  CONFIG: KVNamespace;
  DEPLOY_QUEUE: Queue<DeployQueueMessage>;
  DEPLOY_PRO_QUEUE?: Queue<DeployQueueMessage>;
  DEPLOY_LARGE_QUEUE?: Queue<DeployQueueMessage>;
  MAINTENANCE_QUEUE: Queue<MaintenanceQueueMessage>;
  ROUTE_MAINTENANCE_QUEUE?: Queue<MaintenanceQueueMessage>;
  ASSET_MAINTENANCE_QUEUE?: Queue<MaintenanceQueueMessage>;
  PROJECT_LOCK_DO: DurableObjectNamespace;
  RATE_LIMIT_DO: DurableObjectNamespace;
  APP_BASE_DOMAIN: string;
  WEB_ORIGIN: string;
  ADMIN_ORIGIN: string;
  API_PUBLIC_BASE_URL: string;
  OAUTH_REDIRECT_BASE_URL?: string;
  GITHUB_CLIENT_ID?: string;
  GITHUB_CLIENT_SECRET?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  SESSION_COOKIE_NAME: string;
  SESSION_SECRET: string;
  RESEND_API_KEY?: string;
  TURNSTILE_SECRET_KEY?: string;
  R2_ACCOUNT_ID?: string;
  R2_ACCESS_KEY_ID?: string;
  R2_SECRET_ACCESS_KEY?: string;
  TEMP_BUCKET_NAME?: string;
  R2_UPLOAD_EXPIRES_SECONDS?: string;
  PROJECT_LOCK_TTL_SECONDS?: string;
  LARGE_DEPLOY_THRESHOLD_BYTES?: string;
  CF_API_TOKEN?: string;
  CF_ZONE_ID?: string;
  CF_FALLBACK_DOMAIN?: string;
};

export type Variables = {
  requestId: string;
  locale: Locale;
  user?: AuthUser;
  admin?: AdminUser;
};

export type Locale = "zh-CN" | "en-US" | "zh-TW" | "ja-JP" | "ko-KR";

export type AuthUser = {
  id: string;
  username: string;
  email: string;
  plan: "free" | "pro";
  planId: string;
  planExpiresAt: Date | null;
  status: string;
  entitlements: PlanEntitlements;
};

export type AdminUser = {
  id: string;
  username: string;
  status: string;
};

export type DeployQueueMessage = {
  deployment_id: string;
  project_id: string;
  user_id: string;
};

export type MaintenanceQueueMessage =
  | {
      type: "route_sync";
      project_id: string;
      deployment_id: string;
    }
  | {
      type: "route_check";
      project_id: string;
      deployment_id: string;
      attempt?: number;
    }
  | {
      type: "asset_prune";
      project_id: string;
      deployment_id: string;
      r2_prefix: string;
    }
  | {
      type: "stats_retention";
    }
  | {
      type: "stats";
      project_id: string;
      deployment_id?: string;
      date: string;
      html_pv: number;
    }
  | {
      type: "traffic_stats";
      domain: string;
      ip: string;
      timestamp: string;
    };
