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

/** لم نصل السيرفر، فلا نعرف جوابه. غيره جواب منه */
export const isOffline = (error: unknown): boolean =>
  error instanceof RequestError && error.code === OFFLINE.code;

export interface RequestOptions {
  method?: string;
  /** ملف يُرسل كما هو، وغيره JSON */
  body?: unknown;
}

const encoded = (body: unknown): RequestInit =>
  body instanceof Blob
    ? { headers: { "Content-Type": "application/octet-stream" }, body }
    : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) };

export async function request(
  path: string,
  { method = "GET", body }: RequestOptions = {},
): Promise<Response> {
  try {
    return await fetch(`/api${path}`, {
      method,
      ...(body === undefined ? {} : encoded(body)),
    });
  } catch {
    throw new RequestError(0, OFFLINE);
  }
}

// الوكيل قد يرد بصفحة خطأ ليست JSON عندما يكون السيرفر متوقفاً
const readJson = (response: Response): Promise<unknown> => response.json().catch(() => undefined);

export const failure = async (response: Response): Promise<RequestError> =>
  new RequestError(
    response.status,
    ((await readJson(response)) as ApiError | undefined) ?? OFFLINE,
  );

export async function api<T>(path: string, options?: RequestOptions): Promise<T> {
  const response = await request(path, options);
  if (!response.ok) throw await failure(response);
  const data = await readJson(response);
  // null جواب أيضاً: لا شيء محفوظ بعد
  if (data === undefined) throw new RequestError(response.status, OFFLINE);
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
