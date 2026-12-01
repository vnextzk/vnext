import { type ErrorCode, VnextError, createId, ok } from "@vnext/shared";
import type { Context, MiddlewareHandler } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import type { Env, Locale, Variables } from "../types.js";
import { hmacSha256Hex, timingSafeEqual } from "./crypto.js";

const supportedLocales: Locale[] = ["zh-CN", "en-US", "zh-TW", "ja-JP", "ko-KR"];

export type AppContext = Context<{ Bindings: Env; Variables: Variables }>;
export type AppMiddleware = MiddlewareHandler<{ Bindings: Env; Variables: Variables }>;

export const requestContext: AppMiddleware = async (c, next) => {
  const requestId = c.req.header("x-request-id")?.trim() || createId("req");
  const locale = resolveLocale(c.req.header("accept-language"));
  c.set("requestId", requestId);
  c.set("locale", locale);
  c.header("x-request-id", requestId);
  c.header("content-language", locale);
  await next();
};

export function jsonOk<T>(c: AppContext, data: T) {
  return c.json(ok(data, c.get("requestId")));
}

export function jsonError(c: AppContext, error: unknown) {
  if (error instanceof VnextError) {
    if (error.code === "INTERNAL_ERROR") {
      console.error("request internal error", {
        requestId: c.get("requestId"),
        method: c.req.method,
        path: c.req.path,
        message: error.message,
        details: error.details,
      });
    }
    setRetryAfterHeader(c, error.details);
    return c.json(
      {
        ok: false,
        error: {
          code: error.code,
          message: localizeError(error.code, error.message, c.get("locale")),
          details: error.details,
        },
        request_id: c.get("requestId"),
      },
      error.status as ContentfulStatusCode,
    );
  }
  console.error("request unhandled error", {
    requestId: c.get("requestId"),
    method: c.req.method,
    path: c.req.path,
    error,
  });
  return c.json(
    {
      ok: false,
      error: {
        code: "INTERNAL_ERROR",
        message: localizeError("INTERNAL_ERROR", "Internal server error.", c.get("locale")),
        details: {},
      },
      request_id: c.get("requestId"),
    },
    500,
  );
}

function setRetryAfterHeader(c: AppContext, details: Record<string, unknown>) {
  const retryAfterSeconds = details.retry_after_seconds;
  if (typeof retryAfterSeconds === "number" && Number.isFinite(retryAfterSeconds)) {
    c.header("Retry-After", String(Math.ceil(retryAfterSeconds)));
  }
}

export function readSessionCookie(c: AppContext): string | undefined {
  return getCookie(c, c.env.SESSION_COOKIE_NAME || "vnext_session");
}

export async function readVerifiedSessionToken(c: AppContext): Promise<string | undefined> {
  return readSignedCookie(c, c.env.SESSION_COOKIE_NAME || "vnext_session");
}

export async function readSignedCookie(c: AppContext, name: string): Promise<string | undefined> {
  const value = getCookie(c, name);
  if (!value) {
    return undefined;
  }
  assertSessionSecret(c);
  const decoded = decodeURIComponent(value);
  const [version, token, signature] = decoded.split(".");
  if (version !== "v1" || !token || !signature) {
    return undefined;
  }
  const expected = await hmacSha256Hex(c.env.SESSION_SECRET, token);
  if (!timingSafeEqual(signature, expected)) {
    return undefined;
  }
  return token;
}

export async function writeSessionCookie(c: AppContext, token: string, expires: Date) {
  await writeSignedCookie(c, c.env.SESSION_COOKIE_NAME || "vnext_session", token, expires);
}

export async function writeSignedCookie(c: AppContext, name: string, token: string, expires: Date) {
  assertSessionSecret(c);
  const signature = await hmacSha256Hex(c.env.SESSION_SECRET, token);
  setCookie(c, name, `v1.${token}.${signature}`, {
    httpOnly: true,
    secure: true,
    sameSite: "Lax",
    path: "/",
    expires,
  });
}

function assertSessionSecret(c: AppContext) {
  if (!c.env.SESSION_SECRET) {
    throw new VnextError("INTERNAL_ERROR", "SESSION_SECRET is not configured.", {
      missing: "SESSION_SECRET",
    });
  }
}

export function clearSessionCookie(c: AppContext) {
  clearCookie(c, c.env.SESSION_COOKIE_NAME || "vnext_session");
}

export function clearCookie(c: AppContext, name: string) {
  setCookie(c, name, "", {
    httpOnly: true,
    secure: true,
    sameSite: "Lax",
    path: "/",
    maxAge: 0,
  });
}

export function clientIp(c: AppContext): string {
  return c.req.header("cf-connecting-ip") ?? c.req.header("x-forwarded-for") ?? "0.0.0.0";
}

export function getNumber(value: string | undefined, fallback: number): number {
  if (!value) {
    return fallback;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function resolveLocale(header: string | undefined): Locale {
  if (!header) {
    return "en-US";
  }
  const requested = header
    .split(",")
    .map((part) => part.split(";")[0]?.trim())
    .filter(Boolean);
  for (const locale of requested) {
    const exact = supportedLocales.find(
      (supported) => supported.toLowerCase() === locale.toLowerCase(),
    );
    if (exact) {
      return exact;
    }
    const prefix = locale.split("-")[0]?.toLowerCase();
    const prefixed = supportedLocales.find((supported) =>
      supported.toLowerCase().startsWith(`${prefix}-`),
    );
    if (prefixed) {
      return prefixed;
    }
  }
  return "en-US";
}

const messages: Partial<Record<ErrorCode, Record<Locale, string>>> = {
  VALIDATION_FAILED: {
    "zh-CN": "请求参数不正确。",
    "en-US": "Invalid request body.",
    "zh-TW": "請求參數不正確。",
    "ja-JP": "リクエストパラメータが正しくありません。",
    "ko-KR": "요청 매개변수가 올바르지 않습니다.",
  },
  BAD_REQUEST: {
    "zh-CN": "请求参数有误。",
    "en-US": "Bad request.",
    "zh-TW": "請求參數有誤。",
    "ja-JP": "リクエストパラメータが無効です。",
    "ko-KR": "요청 매개변수가 잘못되었습니다.",
  },
  UNAUTHORIZED: {
    "zh-CN": "请先登录。",
    "en-US": "Login required.",
    "zh-TW": "請先登入。",
    "ja-JP": "先にログインしてください。",
    "ko-KR": "먼저 로그인해 주세요.",
  },
  FORBIDDEN: {
    "zh-CN": "无权限执行此操作。",
    "en-US": "Forbidden.",
    "zh-TW": "無權限執行此操作。",
    "ja-JP": "アクセスが拒否されました。",
    "ko-KR": "접근이 거부되었습니다.",
  },
  NOT_FOUND: {
    "zh-CN": "资源未找到。",
    "en-US": "Not found.",
    "zh-TW": "資源未找到。",
    "ja-JP": "リソースが見つかりません。",
    "ko-KR": "리소스를 찾을 수 없습니다.",
  },
  RATE_LIMITED: {
    "zh-CN": "请求过于频繁，请稍后重试。",
    "en-US": "Too many requests.",
    "zh-TW": "請求過於頻繁，請稍後重試。",
    "ja-JP": "リクエストが多すぎます。",
    "ko-KR": "요청이 너무 많습니다.",
  },
  MAINTENANCE_MODE: {
    "zh-CN": "服务维护中，请稍后再试。",
    "en-US": "Service is under maintenance.",
    "zh-TW": "服務維護中，請稍後再試。",
    "ja-JP": "メンテナンス中です。後でもう一度お試しください。",
    "ko-KR": "서비스 점검 중입니다. 나중에 다시 시도해 주세요.",
  },
  INTERNAL_ERROR: {
    "zh-CN": "服务暂时异常。",
    "en-US": "Internal server error.",
    "zh-TW": "服務暫時異常。",
    "ja-JP": "サービスで一時的な問題が発生しています。",
    "ko-KR": "서비스에 일시적인 문제가 발생했습니다.",
  },
  USERNAME_TAKEN: {
    "zh-CN": "用户名已存在。",
    "en-US": "Username is already taken.",
    "zh-TW": "用戶名已存在。",
    "ja-JP": "ユーザー名は既に使用されています。",
    "ko-KR": "사용자 이름이 이미 사용 중입니다.",
  },
  USERNAME_INVALID: {
    "zh-CN": "用户名格式不正确。",
    "en-US": "Invalid username format.",
    "zh-TW": "用戶名格式不正確。",
    "ja-JP": "ユーザー名の形式が正しくありません。",
    "ko-KR": "사용자 이름 형식이 올바르지 않습니다.",
  },
  PASSWORD_WEAK: {
    "zh-CN": "密码强度不足。",
    "en-US": "Password is too weak.",
    "zh-TW": "密碼強度不足。",
    "ja-JP": "パスワードの強度が不十分です。",
    "ko-KR": "비밀번호 강도가 부족합니다.",
  },
  LOGIN_FAILED: {
    "zh-CN": "账号或密码错误。",
    "en-US": "Invalid account or password.",
    "zh-TW": "帳號或密碼錯誤。",
    "ja-JP": "アカウントまたはパスワードが正しくありません。",
    "ko-KR": "계정 또는 비밀번호가 올바르지 않습니다.",
  },
  EMAIL_ALREADY_USED: {
    "zh-CN": "该邮箱已被使用。",
    "en-US": "Email is already used.",
    "zh-TW": "該郵箱已被使用。",
    "ja-JP": "このメールアドレスは既に使用されています。",
    "ko-KR": "이 이메일은 이미 사용 중입니다.",
  },
  EMAIL_INVALID: {
    "zh-CN": "邮箱格式不正确。",
    "en-US": "Invalid email format.",
    "zh-TW": "郵箱格式不正確。",
    "ja-JP": "メールアドレスの形式が正しくありません。",
    "ko-KR": "이메일 형식이 올바르지 않습니다.",
  },
  EMAIL_CODE_INVALID: {
    "zh-CN": "验证码无效。",
    "en-US": "Invalid verification code.",
    "zh-TW": "驗證碼無效。",
    "ja-JP": "認証コードが無効です。",
    "ko-KR": "인증 코드가 올바르지 않습니다.",
  },
  EMAIL_CODE_EXPIRED: {
    "zh-CN": "验证码已过期。",
    "en-US": "Verification code expired.",
    "zh-TW": "驗證碼已過期。",
    "ja-JP": "認証コードの有効期限が切れています。",
    "ko-KR": "인증 코드가 만료되었습니다.",
  },
  EMAIL_RATE_LIMITED_ADDRESS: {
    "zh-CN": "该邮箱请求过于频繁，请稍后重试。",
    "en-US": "Too many requests for this email.",
    "zh-TW": "該郵箱請求過於頻繁，請稍後重試。",
    "ja-JP": "このメールアドレスへのリクエストが多すぎます。",
    "ko-KR": "이 이메일로 요청이 너무 많습니다.",
  },
  EMAIL_RATE_LIMITED_IP: {
    "zh-CN": "请求过于频繁，请稍后重试。",
    "en-US": "Too many requests.",
    "zh-TW": "請求過於頻繁，請稍後重試。",
    "ja-JP": "リクエストが多すぎます。",
    "ko-KR": "요청이 너무 많습니다.",
  },
  EMAIL_PROVIDER_FAILED: {
    "zh-CN": "发送邮件失败，请稍后重试。",
    "en-US": "Failed to send email.",
    "zh-TW": "發送郵件失敗，請稍後重試。",
    "ja-JP": "メールの送信に失敗しました。",
    "ko-KR": "이메일 전송에 실패했습니다.",
  },
  CAPTCHA_REQUIRED: {
    "zh-CN": "请完成安全验证。",
    "en-US": "Captcha required.",
    "zh-TW": "請完成安全驗證。",
    "ja-JP": "キャプチャが必要です。",
    "ko-KR": "캡차가 필요합니다.",
  },
  CAPTCHA_INVALID: {
    "zh-CN": "安全验证配置异常。",
    "en-US": "Turnstile is not configured.",
    "zh-TW": "安全驗證配置異常。",
    "ja-JP": "Turnstileが設定されていません。",
    "ko-KR": "Turnstile이 구성되지 않았습니다.",
  },
  PROJECT_NOT_FOUND: {
    "zh-CN": "项目未找到。",
    "en-US": "Project not found.",
    "zh-TW": "項目未找到。",
    "ja-JP": "プロジェクトが見つかりません。",
    "ko-KR": "프로젝트를 찾을 수 없습니다.",
  },
  PROJECT_FORBIDDEN: {
    "zh-CN": "无权访问该项目。",
    "en-US": "Access to this project is forbidden.",
    "zh-TW": "無權存取該項目。",
    "ja-JP": "このプロジェクトへのアクセスが拒否されました。",
    "ko-KR": "이 프로젝트에 대한 접근이 거부되었습니다.",
  },
  PROJECT_NAME_TAKEN: {
    "zh-CN": "项目名称已存在。",
    "en-US": "Project name is already taken.",
    "zh-TW": "項目名稱已存在。",
    "ja-JP": "プロジェクト名は既に使用されています。",
    "ko-KR": "프로젝트 이름이 이미 사용 중입니다.",
  },
  PROJECT_QUOTA_EXCEEDED: {
    "zh-CN": "项目数量已达上限。",
    "en-US": "Project quota exceeded.",
    "zh-TW": "項目數量已達上限。",
    "ja-JP": "プロジェクト数の上限に達しました。",
    "ko-KR": "프로젝트 수 제한에 도달했습니다.",
  },
  PROJECT_DELETED: {
    "zh-CN": "项目已被删除。",
    "en-US": "Project is deleted.",
    "zh-TW": "項目已被刪除。",
    "ja-JP": "プロジェクトは削除されました。",
    "ko-KR": "프로젝트가 삭제되었습니다.",
  },
  PROJECT_BANNED: {
    "zh-CN": "项目已被封禁。",
    "en-US": "Project is banned.",
    "zh-TW": "項目已被封禁。",
    "ja-JP": "プロジェクトは停止されています。",
    "ko-KR": "프로젝트가 차단되었습니다.",
  },
  SUBDOMAIN_TAKEN: {
    "zh-CN": "子域名已被占用。",
    "en-US": "Subdomain is already taken.",
    "zh-TW": "子域名已被佔用。",
    "ja-JP": "サブドメインは既に使用されています。",
    "ko-KR": "서브도메인이 이미 사용 중입니다.",
  },
  SUBDOMAIN_INVALID: {
    "zh-CN": "自定义域名与保留地址冲突。",
    "en-US": "Custom subdomain conflicts with reserved URL.",
    "zh-TW": "自訂域名與保留地址衝突。",
    "ja-JP": "カスタムサブドメインが予約URLと競合しています。",
    "ko-KR": "사용자 정의 서브도메인이 예약된 URL과 충돌합니다.",
  },
  DEPLOY_CONFLICT: {
    "zh-CN": "该项目当前有部署或回滚操作进行中。",
    "en-US": "Deployment or rollback in progress.",
    "zh-TW": "該項目當前有部署或回滾操作進行中。",
    "ja-JP": "このプロジェクトはデプロイまたはロールバック中です。",
    "ko-KR": "이 프로젝트는 배포 또는 롤백이 진행 중입니다.",
  },
  DEPLOY_IN_PROGRESS: {
    "zh-CN": "部署进行中。",
    "en-US": "Deployment in progress.",
    "zh-TW": "部署進行中。",
    "ja-JP": "デプロイ中です。",
    "ko-KR": "배포가 진행 중입니다.",
  },
  DEPLOYMENT_STATE_INVALID: {
    "zh-CN": "当前状态不允许上传。",
    "en-US": "Deployment is not waiting for upload.",
    "zh-TW": "當前狀態不允許上傳。",
    "ja-JP": "現在の状態ではアップロードできません。",
    "ko-KR": "현재 상태에서는 업로드할 수 없습니다.",
  },
  DEPLOY_RATE_LIMITED: {
    "zh-CN": "部署请求过于频繁，请稍后重试。",
    "en-US": "Too many deploy requests.",
    "zh-TW": "部署請求過於頻繁，請稍後重試。",
    "ja-JP": "デプロイリクエストが多すぎます。",
    "ko-KR": "배포 요청이 너무 많습니다.",
  },
  DEPLOY_QUOTA_EXCEEDED: {
    "zh-CN": "今日部署次数已达上限。",
    "en-US": "Daily deploy quota exceeded.",
    "zh-TW": "今日部署次數已達上限。",
    "ja-JP": "本日のデプロイ回数の上限に達しました。",
    "ko-KR": "오늘의 배포 횟수 제한에 도달했습니다.",
  },
  UPLOAD_TOKEN_EXPIRED: {
    "zh-CN": "上传令牌已过期。",
    "en-US": "Upload token has expired.",
    "zh-TW": "上傳令牌已過期。",
    "ja-JP": "アップロードトークンの有効期限が切れています。",
    "ko-KR": "업로드 토큰이 만료되었습니다.",
  },
  UPLOAD_NOT_FOUND: {
    "zh-CN": "上传资源未找到。",
    "en-US": "Upload not found.",
    "zh-TW": "上傳資源未找到。",
    "ja-JP": "アップロードリソースが見つかりません。",
    "ko-KR": "업로드 리소스를 찾을 수 없습니다.",
  },
  UPLOAD_SIZE_MISMATCH: {
    "zh-CN": "上传文件大小不匹配。",
    "en-US": "Uploaded ZIP size mismatch.",
    "zh-TW": "上傳檔案大小不匹配。",
    "ja-JP": "アップロードされたZIPのサイズが一致しません。",
    "ko-KR": "업로드된 ZIP 크기가 일치하지 않습니다.",
  },
  ARTIFACT_TYPE_INVALID: {
    "zh-CN": "不支持的部署产物类型。",
    "en-US": "Unsupported deployment artifact type.",
    "zh-TW": "不支援的部署產物類型。",
    "ja-JP": "サポートされていないデプロイアーティファクトタイプです。",
    "ko-KR": "지원되지 않는 배포 아티팩트 유형입니다.",
  },
  ARTIFACT_TOO_LARGE: {
    "zh-CN": "部署产物过大。",
    "en-US": "Deployment artifact is too large.",
    "zh-TW": "部署產物過大。",
    "ja-JP": "デプロイアーティファクトが大きすぎます。",
    "ko-KR": "배포 아티팩트가 너무 큽니다.",
  },
  ARTIFACT_HASH_MISMATCH: {
    "zh-CN": "部署产物校验失败。",
    "en-US": "Artifact hash mismatch.",
    "zh-TW": "部署產物校驗失敗。",
    "ja-JP": "アーティファクトのハッシュが一致しません。",
    "ko-KR": "아티팩트 해시가 일치하지 않습니다.",
  },
  HTML_INVALID: {
    "zh-CN": "HTML 格式无效。",
    "en-US": "Invalid HTML format.",
    "zh-TW": "HTML 格式無效。",
    "ja-JP": "HTMLの形式が無効です。",
    "ko-KR": "HTML 형식이 유효하지 않습니다.",
  },
  ZIP_HASH_MISMATCH: {
    "zh-CN": "ZIP 文件校验失败。",
    "en-US": "ZIP hash mismatch.",
    "zh-TW": "ZIP 檔案校驗失敗。",
    "ja-JP": "ZIPファイルのハッシュが一致しません。",
    "ko-KR": "ZIP 파일 해시가 일치하지 않습니다.",
  },
  ZIP_TOO_LARGE: {
    "zh-CN": "ZIP 文件过大。",
    "en-US": "ZIP file is too large.",
    "zh-TW": "ZIP 檔案過大。",
    "ja-JP": "ZIPファイルが大きすぎます。",
    "ko-KR": "ZIP 파일이 너무 큽니다.",
  },
  UNPACKED_TOO_LARGE: {
    "zh-CN": "解压后文件过大。",
    "en-US": "Unpacked content is too large.",
    "zh-TW": "解壓縮後檔案過大。",
    "ja-JP": "展開後のコンテンツが大きすぎます。",
    "ko-KR": "압축 해제 후 콘텐츠가 너무 큽니다.",
  },
  TOO_MANY_FILES: {
    "zh-CN": "文件数量过多。",
    "en-US": "Too many files.",
    "zh-TW": "檔案數量過多。",
    "ja-JP": "ファイル数が多すぎます。",
    "ko-KR": "파일 수가 너무 많습니다.",
  },
  INDEX_HTML_MISSING: {
    "zh-CN": "缺少 index.html 文件。",
    "en-US": "index.html is missing.",
    "zh-TW": "缺少 index.html 檔案。",
    "ja-JP": "index.htmlが見つかりません。",
    "ko-KR": "index.html 파일이 없습니다.",
  },
  ZIP_PATH_TRAVERSAL: {
    "zh-CN": "ZIP 包含不安全的路径。",
    "en-US": "ZIP contains unsafe paths.",
    "zh-TW": "ZIP 包含不安全的路徑。",
    "ja-JP": "ZIPに安全でないパスが含まれています。",
    "ko-KR": "ZIP에 안전하지 않은 경로가 포함되어 있습니다.",
  },
  ZIP_INVALID_ENTRY: {
    "zh-CN": "ZIP 包含无效条目。",
    "en-US": "ZIP contains invalid entries.",
    "zh-TW": "ZIP 包含無效條目。",
    "ja-JP": "ZIPに無効なエントリが含まれています。",
    "ko-KR": "ZIP에 유효하지 않은 항목이 포함되어 있습니다.",
  },
  CONTENT_BLOCKED: {
    "zh-CN": "内容包含违规信息。",
    "en-US": "Content contains prohibited material.",
    "zh-TW": "內容包含違規資訊。",
    "ja-JP": "禁止されたコンテンツが含まれています。",
    "ko-KR": "금지된 콘텐츠가 포함되어 있습니다.",
  },
  R2_UPLOAD_FAILED: {
    "zh-CN": "文件存储上传失败。",
    "en-US": "Storage upload failed.",
    "zh-TW": "檔案儲存上傳失敗。",
    "ja-JP": "ストレージへのアップロードに失敗しました。",
    "ko-KR": "스토리지 업로드에 실패했습니다.",
  },
  KV_UPDATE_FAILED: {
    "zh-CN": "路由配置更新失败。",
    "en-US": "Route configuration update failed.",
    "zh-TW": "路由配置更新失敗。",
    "ja-JP": "ルート設定の更新に失敗しました。",
    "ko-KR": "라우트 설정 업데이트에 실패했습니다.",
  },
  ROUTE_CHECK_FAILED: {
    "zh-CN": "路由检查失败。",
    "en-US": "Route check failed.",
    "zh-TW": "路由檢查失敗。",
    "ja-JP": "ルートチェックに失敗しました。",
    "ko-KR": "라우트 확인에 실패했습니다.",
  },
  JOB_TIMEOUT: {
    "zh-CN": "任务执行超时。",
    "en-US": "Job timed out.",
    "zh-TW": "任務執行逾時。",
    "ja-JP": "ジョブがタイムアウトしました。",
    "ko-KR": "작업 시간이 초과되었습니다.",
  },
  ROLLBACK_NOT_ALLOWED: {
    "zh-CN": "回滚是 Pro 专属功能。",
    "en-US": "Rollback is a Pro feature.",
    "zh-TW": "回滾是 Pro 專屬功能。",
    "ja-JP": "ロールバックはPro機能です。",
    "ko-KR": "롤백은 Pro 기능입니다.",
  },
  ROLLBACK_TARGET_NOT_FOUND: {
    "zh-CN": "回滚目标未找到。",
    "en-US": "Rollback target was not found.",
    "zh-TW": "回滾目標未找到。",
    "ja-JP": "ロールバック先が見つかりません。",
    "ko-KR": "롤백 대상을 찾을 수 없습니다.",
  },
  ROLLBACK_TARGET_INVALID: {
    "zh-CN": "回滚目标无效。",
    "en-US": "Rollback target is invalid.",
    "zh-TW": "回滾目標無效。",
    "ja-JP": "ロールバック先が無効です。",
    "ko-KR": "롤백 대상이 유효하지 않습니다.",
  },
  ROLLBACK_CONFLICT: {
    "zh-CN": "该项目当前有部署或回滚操作进行中。",
    "en-US": "Deployment or rollback in progress.",
    "zh-TW": "該項目當前有部署或回滾操作進行中。",
    "ja-JP": "このプロジェクトはデプロイまたはロールバック中です。",
    "ko-KR": "이 프로젝트는 배포 또는 롤백이 진행 중입니다.",
  },
  ROLLBACK_KV_UPDATE_FAILED: {
    "zh-CN": "网关路由更新失败。",
    "en-US": "Failed to update gateway route.",
    "zh-TW": "閘道路由更新失敗。",
    "ja-JP": "ゲートウェイルートの更新に失敗しました。",
    "ko-KR": "게이트웨이 경로 업데이트에 실패했습니다.",
  },
  TOKEN_INVALID: {
    "zh-CN": "CLI 令牌无效。",
    "en-US": "Invalid CLI token.",
    "zh-TW": "CLI 令牌無效。",
    "ja-JP": "CLIトークンが無効です。",
    "ko-KR": "CLI 토큰이 유효하지 않습니다.",
  },
  TOKEN_REQUIRED: {
    "zh-CN": "需要 CLI 令牌。",
    "en-US": "CLI token required.",
    "zh-TW": "需要 CLI 令牌。",
    "ja-JP": "CLIトークンが必要です。",
    "ko-KR": "CLI 토큰이 필요합니다.",
  },
  TOKEN_REVOKED: {
    "zh-CN": "CLI 令牌已被撤销。",
    "en-US": "CLI token has been revoked.",
    "zh-TW": "CLI 令牌已被撤銷。",
    "ja-JP": "CLIトークンが取り消されました。",
    "ko-KR": "CLI 토큰이 취소되었습니다.",
  },
  AUTHORIZATION_PENDING: {
    "zh-CN": "CLI 授权等待确认。",
    "en-US": "CLI authorization pending.",
    "zh-TW": "CLI 授權等待確認。",
    "ja-JP": "CLI認証が確認待ちです。",
    "ko-KR": "CLI 인증 승인을 기다리고 있습니다.",
  },
  AUTHORIZATION_EXPIRED: {
    "zh-CN": "CLI 授权已过期，请重新登录。",
    "en-US": "CLI authorization expired.",
    "zh-TW": "CLI 授權已過期，請重新登入。",
    "ja-JP": "CLI認証の有効期限が切れました。",
    "ko-KR": "CLI 인증이 만료되었습니다.",
  },
  ADMIN_REQUIRED: {
    "zh-CN": "需要管理员登录。",
    "en-US": "Admin login required.",
    "zh-TW": "需要管理員登入。",
    "ja-JP": "管理者ログインが必要です。",
    "ko-KR": "관리자 로그인이 필요합니다.",
  },
  REDEEM_CODE_INVALID: {
    "zh-CN": "兑换码无效。",
    "en-US": "Redeem code is invalid.",
    "zh-TW": "兌換碼無效。",
    "ja-JP": "利用コードが無効です。",
    "ko-KR": "사용 코드가 유효하지 않습니다.",
  },
  REDEEM_CODE_DISABLED: {
    "zh-CN": "兑换码已停用。",
    "en-US": "Redeem code is disabled.",
    "zh-TW": "兌換碼已停用。",
    "ja-JP": "利用コードは無効化されています。",
    "ko-KR": "사용 코드가 비활성화되었습니다.",
  },
  REDEEM_CODE_EXPIRED: {
    "zh-CN": "兑换码已过期。",
    "en-US": "Redeem code has expired.",
    "zh-TW": "兌換碼已過期。",
    "ja-JP": "利用コードの有効期限が切れています。",
    "ko-KR": "사용 코드가 만료되었습니다.",
  },
  REDEEM_CODE_QUOTA_EXCEEDED: {
    "zh-CN": "兑换码使用次数已达上限。",
    "en-US": "Redeem code usage limit reached.",
    "zh-TW": "兌換碼使用次數已達上限。",
    "ja-JP": "利用コードの使用回数制限に達しました。",
    "ko-KR": "사용 코드 사용 횟수 제한에 도달했습니다.",
  },
  REDEEM_CODE_USED: {
    "zh-CN": "兑换码已被使用。",
    "en-US": "Redeem code already used.",
    "zh-TW": "兌換碼已被使用。",
    "ja-JP": "利用コードは既に使用されています。",
    "ko-KR": "사용 코드가 이미 사용되었습니다.",
  },
  REGISTRATION_EXPIRED: {
    "zh-CN": "注册超时，请重新开始。",
    "en-US": "Registration expired.",
    "zh-TW": "註冊逾時，請重新開始。",
    "ja-JP": "登録が期限切れです。",
    "ko-KR": "등록이 만료되었습니다.",
  },
  REGISTRATION_DISABLED: {
    "zh-CN": "注册功能已关闭。",
    "en-US": "Registration is disabled.",
    "zh-TW": "註冊功能已關閉。",
    "ja-JP": "登録は無効になっています。",
    "ko-KR": "등록이 비활성화되었습니다.",
  },
  TERMS_NOT_ACCEPTED: {
    "zh-CN": "请先阅读并同意用户协议和隐私政策。",
    "en-US": "Please accept the Terms of Service and Privacy Policy.",
    "zh-TW": "請先閱讀並同意用戶協議和隱私政策。",
    "ja-JP": "利用規約とプライバシーポリシーに同意してください。",
    "ko-KR": "서비스 약관과 개인정보 처리방침에 동의해 주세요.",
  },
  PAYMENT_CONFIG_MISSING: {
    "zh-CN": "支付服务未配置。",
    "en-US": "Payment provider is not configured.",
    "zh-TW": "支付服務未配置。",
    "ja-JP": "決済プロバイダーが設定されていません。",
    "ko-KR": "결제 제공업체가 구성되지 않았습니다.",
  },
  PAYMENT_PROVIDER_FAILED: {
    "zh-CN": "支付服务异常。",
    "en-US": "Payment provider failed.",
    "zh-TW": "支付服務異常。",
    "ja-JP": "決済プロバイダーでエラーが発生しました。",
    "ko-KR": "결제 제공업체 오류가 발생했습니다.",
  },
  PAYMENT_ORDER_NOT_FOUND: {
    "zh-CN": "支付订单未找到。",
    "en-US": "Payment order not found.",
    "zh-TW": "支付訂單未找到。",
    "ja-JP": "注文が見つかりません。",
    "ko-KR": "결제 주문을 찾을 수 없습니다.",
  },
  PAYMENT_ORDER_INVALID: {
    "zh-CN": "支付订单无效。",
    "en-US": "Payment order is invalid.",
    "zh-TW": "支付訂單無效。",
    "ja-JP": "注文が無効です。",
    "ko-KR": "결제 주문이 유효하지 않습니다.",
  },
  PAYMENT_SIGNATURE_INVALID: {
    "zh-CN": "支付签名验证失败。",
    "en-US": "Payment signature verification failed.",
    "zh-TW": "支付簽名驗證失敗。",
    "ja-JP": "決済署名の検証に失敗しました。",
    "ko-KR": "결제 서명 확인에 실패했습니다.",
  },
  MESSAGE_TEMPLATE_NOT_FOUND: {
    "zh-CN": "消息模板未找到。",
    "en-US": "Message template not found.",
    "zh-TW": "消息範本未找到。",
    "ja-JP": "メッセージテンプレートが見つかりません。",
    "ko-KR": "메시지 템플릿을 찾을 수 없습니다.",
  },
  MESSAGE_TEMPLATE_CODE_TAKEN: {
    "zh-CN": "消息模板代码已存在。",
    "en-US": "Message template code is already taken.",
    "zh-TW": "消息範本代碼已存在。",
    "ja-JP": "メッセージテンプレートコードは既に使用されています。",
    "ko-KR": "메시지 템플릿 코드가 이미 사용 중입니다.",
  },
  MESSAGE_TEMPLATE_REQUIRED: {
    "zh-CN": "消息模板为必填项。",
    "en-US": "Message template is required.",
    "zh-TW": "消息範本為必填項。",
    "ja-JP": "メッセージテンプレートは必須です。",
    "ko-KR": "메시지 템플릿은 필수입니다.",
  },
  MESSAGE_TEMPLATE_INVALID: {
    "zh-CN": "消息模板无效。",
    "en-US": "Message template is invalid.",
    "zh-TW": "消息範本無效。",
    "ja-JP": "メッセージテンプレートが無効です。",
    "ko-KR": "메시지 템플릿이 유효하지 않습니다.",
  },
  USER_NOT_FOUND: {
    "zh-CN": "用户未找到。",
    "en-US": "User not found.",
    "zh-TW": "用戶未找到。",
    "ja-JP": "ユーザーが見つかりません。",
    "ko-KR": "사용자를 찾을 수 없습니다.",
  },
};

function localizeError(code: ErrorCode, fallback: string, locale: Locale): string {
  return messages[code]?.[locale] ?? messages[code]?.["en-US"] ?? fallback;
}
