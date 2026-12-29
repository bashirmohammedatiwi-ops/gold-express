import type { Upload, UploadSummary } from "@dahab/shared";
import { queryOptions } from "@tanstack/react-query";
import type { DotTone } from "@/components/ui";
import { formatNumber } from "@/lib/format";
import { own } from "../api";

export const UPLOADS = "/shipment-uploads";

export const uploadsQuery = queryOptions({
  queryKey: ["own-uploads"],
  queryFn: () => own<UploadSummary[]>(UPLOADS),
});
export const uploadQuery = (id: number) =>
  queryOptions({
    queryKey: ["own-upload", id],
    queryFn: () => own<Upload>(`${UPLOADS}/${id}`),
  });

/** ماذا بقي في هذا الملف */
export function stateOfUpload({ ready, doubtful, refused, created }: UploadSummary): {
  tone: DotTone;
  text: string;
} {
  const parts = [
    created > 0 && `أُضيف ${formatNumber(created)}`,
    ready > 0 && `ينتظر الإضافة ${formatNumber(ready)}`,
    doubtful > 0 && `مكرر ${formatNumber(doubtful)}`,
    refused > 0 && `يحتاج تصحيحاً ${formatNumber(refused)}`,
  ].filter((part) => part !== false);
  return {
    tone: ready > 0 || created === 0 ? "warn" : refused > 0 ? "bad" : "good",
    text: parts.join("، ") || "لم نعرف أعمدته بعد",
  };
}
