import { failure, request } from "./api";

/** يجلب الملف ثم يحفظه، فتظهر رسالة السيرفر في الشاشة إذا رفضه */
export async function downloadFile(path: string): Promise<void> {
  const response = await request(path);
  if (!response.ok) throw await failure(response);
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = nameOf(response.headers.get("Content-Disposition"));
  link.click();
  URL.revokeObjectURL(url);
}

const nameOf = (disposition: string | null): string =>
  decodeURIComponent(disposition?.match(/filename\*=UTF-8''(.+)$/)?.[1] ?? "");
