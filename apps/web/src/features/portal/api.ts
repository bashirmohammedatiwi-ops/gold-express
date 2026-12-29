import { inOrderWords } from "@dahab/shared";
import { api, RequestError, type RequestOptions } from "@/lib/api";
import { downloadFile } from "@/lib/download";

/** رسالة السيرفر بكلمات التاجر، فلا يقرأ «شحنة» بين «طلباته» */
function inHisWords(error: unknown): unknown {
  if (!(error instanceof RequestError)) return error;
  const { status, code, message, fields } = error;
  return new RequestError(status, {
    code,
    message: inOrderWords(message),
    fields: Object.fromEntries(
      Object.entries(fields).map(([name, text]) => [name, inOrderWords(text)]),
    ),
  });
}

/** كل ما تطلبه البوابة من السيرفر. المسار بعد ‎/api/merchant-app‎ */
export async function own<T>(path: string, options?: RequestOptions): Promise<T> {
  try {
    return await api<T>(`/merchant-app${path}`, options);
  } catch (error) {
    throw inHisWords(error);
  }
}
export const send = <T = { ok: true }>(path: string, body?: object, method = "POST"): Promise<T> =>
  own<T>(path, { method, ...(body && { body }) });

export async function ownFile(path: string): Promise<number | null> {
  try {
    return await downloadFile(path);
  } catch (error) {
    throw inHisWords(error);
  }
}
