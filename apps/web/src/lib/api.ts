import type { ApiError } from "@dahab/shared";

export class RequestError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fields: Record<string, string>;

  constructor(status: number, body: ApiError) {
    super(body.message);
    this.status = status;
    this.code = body.code;
    this.fields = body.fields ?? {};
  }
}

const OFFLINE: ApiError = {
  code: "offline",
  message: "تعذر الاتصال بالسيرفر. تأكد من الإنترنت وحاول مرة ثانية",
};

export async function api<T>(
  path: string,
  { method = "GET", body }: { method?: string; body?: unknown } = {},
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      ...(body === undefined
        ? {}
        : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
    });
  } catch {
    throw new RequestError(0, OFFLINE);
  }
  // الوكيل قد يرد بصفحة خطأ ليست JSON عندما يكون السيرفر متوقفاً
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok || data === null) {
    throw new RequestError(response.status, (data as ApiError | null) ?? OFFLINE);
  }
  return data as T;
}

export function queryString(values: Record<string, string | number | null | undefined>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined && value !== null && value !== "") params.set(key, String(value));
  }
  const text = params.toString();
  return text ? `?${text}` : "";
}
