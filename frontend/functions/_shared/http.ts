export type ApiErrorCode =
  | "BAD_REQUEST"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "INTERNAL_ERROR";

export function json(data: unknown, init: ResponseInit = {}) {
  const headers = new Headers(init.headers);
  headers.set("content-type", "application/json; charset=utf-8");
  return new Response(JSON.stringify(data), { ...init, headers });
}

export function error(status: number, code: ApiErrorCode, message: string) {
  return json({ error: { code, message } }, { status });
}

export async function readJson<T>(request: Request): Promise<T> {
  return JSON.parse(await readJsonText(request)) as T;
}

export async function readJsonText(request: Request): Promise<string> {
  const contentType = request.headers.get("content-type") || "";
  if (!contentType.includes("application/json")) {
    throw new RequestError(415, "BAD_REQUEST", "Expected application/json request body.");
  }
  return await request.text();
}

export class RequestError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: ApiErrorCode,
    message: string
  ) {
    super(message);
  }
}

export function handleError(cause: unknown) {
  if (cause instanceof RequestError) {
    return error(cause.status, cause.code, cause.message);
  }
  console.error(cause);
  return error(500, "INTERNAL_ERROR", "Unexpected server error.");
}
