import { type ApiError, HOME_WORK, WORK_HEADER } from "@dahab/shared";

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
  expectedUserId?: string;
  method?: string;
  signal?: AbortSignal;
  /** ملف يُرسل كما هو، وغيره JSON */
  body?: unknown;
}

const encoded = (body: unknown): { type: string; body: BodyInit } =>
  body instanceof Blob
    ? { type: "application/octet-stream", body }
    : { type: "application/json", body: JSON.stringify(body) };

/** بأي عمل فُتحت هذه الصفحة. يُرسل مع كل طلب، فلا يُنفذ في فرع ما كُتب لفرع آخر */
let work: string | undefined;
export const workAs = (coverId: number | null): void => {
  work = String(coverId ?? HOME_WORK);
};

export async function request(
  path: string,
  { method = "GET", body, signal, expectedUserId }: RequestOptions = {},
): Promise<Response> {
  const sent = body === undefined ? undefined : encoded(body);
  try {
    return await fetch(`/api${path}`, {
      method,
      headers: {
        ...(expectedUserId && { "x-expected-user-id": expectedUserId }),
        ...(work && { [WORK_HEADER]: work }),
        ...(sent && { "Content-Type": sent.type }),
      },
      ...(sent && { body: sent.body }),
      ...(signal && { signal }),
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
