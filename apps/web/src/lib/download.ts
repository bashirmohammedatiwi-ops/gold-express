import { exportQueuedSchema } from "@dahab/shared";
import { failure, type RequestOptions, request } from "./api";

/** يجلب الملف ثم يحفظه، فتظهر رسالة السيرفر في الشاشة إذا رفضه. الطويل لا يخرج الآن، ويرجع رقمه */
export async function downloadFile(path: string, options?: RequestOptions): Promise<number | null> {
  const response = await request(path, options);
  if (!response.ok) throw await failure(response);
  if (response.status === 202) return exportQueuedSchema.parse(await response.json()).fileId;
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = nameOf(response.headers.get("Content-Disposition"));
  link.click();
  URL.revokeObjectURL(url);
  return null;
}

const nameOf = (disposition: string | null): string =>
  decodeURIComponent(disposition?.match(/filename\*=UTF-8''(.+)$/)?.[1] ?? "");
