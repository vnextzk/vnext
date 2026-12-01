export type ApiSuccess<T> = {
  ok: true;
  data: T;
  request_id: string;
};

export type ApiFailure = {
  ok: false;
  error: {
    code: string;
    message: string;
    details: Record<string, unknown>;
  };
  request_id: string;
};

export type ApiResponse<T> = ApiSuccess<T> | ApiFailure;

export function ok<T>(data: T, requestId: string): ApiSuccess<T> {
  return { ok: true, data, request_id: requestId };
}
