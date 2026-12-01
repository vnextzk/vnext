export class ApiError extends Error {
  code: string;
  details: Record<string, unknown>;
  constructor(code: string, message: string, details: Record<string, unknown>) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.details = details;
  }
}

type ApiSuccess<T> = { ok: true; data: T; request_id: string };
type ApiFailure = {
  ok: false;
  error: { code: string; message: string; details: Record<string, unknown> };
  request_id: string;
};
type ApiResponse<T> = ApiSuccess<T> | ApiFailure;

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: mergeHeaders(init?.headers),
  });
  const json: ApiResponse<T> = await res.json();
  if (!json.ok) {
    throw new ApiError(json.error.code, json.error.message, json.error.details);
  }
  return json.data;
}

function mergeHeaders(headers?: HeadersInit) {
  const h = new Headers(headers);
  const locale = localStorage.getItem("vnext_locale") || navigator.language;
  h.set("Accept-Language", locale);
  return h;
}

export async function apiGet<T>(path: string): Promise<T> {
  return apiFetch<T>(path);
}

export async function apiPost<T>(path: string, body: unknown): Promise<T> {
  return apiFetch<T>(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export async function apiPatch<T>(path: string, body: unknown): Promise<T> {
  return apiFetch<T>(path, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export async function apiPut<T>(path: string, body: unknown): Promise<T> {
  return apiFetch<T>(path, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export async function apiDel<T = void>(path: string): Promise<T> {
  return apiFetch<T>(path, { method: "DELETE" });
}
