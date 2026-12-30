"use client";

import { type GoodsAsked, PHOTO_LIMITS, PHOTO_TYPES, type Photo } from "@dahab/shared";
import { useMutation } from "@tanstack/react-query";
import { X } from "lucide-react";
import { FilePick } from "@/components/file-pick";
import { readAsAddress } from "@/components/paper-dialog";
import { FormError, fieldErrors } from "@/components/ui";
import { api } from "@/lib/api";
import { neededWithin } from "./parcel-fields";

/** رُفعت ولم تُحفظ شحنتها بعد. تُعرض من الجهاز نفسه */
export interface GoodsPhoto {
  id: number;
  url: string;
}

/** صورة البضاعة قبل الحفظ. تُرفع حال اختيارها، فلا ينتظرها زر الحفظ */
export function GoodsPhotos({
  merchantId,
  photos,
  asked,
  error,
  onChange,
}: {
  merchantId: number;
  photos: readonly GoodsPhoto[];
  asked: GoodsAsked;
  error: string | undefined;
  onChange: (photos: GoodsPhoto[]) => void;
}) {
  const send = useMutation({
    mutationFn: async (file: File): Promise<GoodsPhoto> => {
      const url = `/shipments/photos?merchantId=${merchantId}`;
      const { id } = await api<Photo>(url, { method: "POST", body: file });
      return { id, url: await readAsAddress(file) };
    },
    onSuccess: (sent) => {
      if (!photos.some(({ id }) => id === sent.id)) onChange([...photos, sent]);
    },
  });
  const problem = error ?? fieldErrors(send.error).photo;
  return (
    <div className="grid col-span-full! content-start gap-2">
      <p className="font-semibold">صورة البضاعة{asked.photo === "optional" && " (اختياري)"}</p>
      {asked.photo === "off" && (
        <p className="text-sm text-muted">ستُرفق الصور السابقة بالوصل ما لم تحذفها.</p>
      )}
      {asked.photo === "range" && <p className="text-sm text-muted">{neededWithin(asked)}</p>}
      <ul aria-label="صور البضاعة" className="flex flex-wrap items-center gap-3">
        {photos.map(({ id, url }, index) => (
          <li key={id} className="relative">
            {/* biome-ignore lint/performance/noImgElement: ملف من جهاز الموظف */}
            <img
              src={url}
              alt={`الصورة ${index + 1}`}
              className="size-24 rounded-control border border-line bg-sand object-cover"
            />
            <button
              type="button"
              aria-label={`احذف الصورة ${index + 1}`}
              className="absolute end-1 top-1 grid size-8 place-items-center rounded-full border border-line bg-panel"
              onClick={() => onChange(photos.filter((photo) => photo.id !== id))}
            >
              <X aria-hidden className="size-4" />
            </button>
          </li>
        ))}
        {asked.photo !== "off" && photos.length < PHOTO_LIMITS.perParcel && (
          <li>
            <FilePick
              label={photos.length === 0 ? "أضف صورة" : "أضف صورة أخرى"}
              name="صورة البضاعة"
              accept={PHOTO_TYPES.join()}
              busy={send.isPending}
              onPick={(file) => send.mutate(file)}
            />
          </li>
        )}
      </ul>
      {problem && (
        <p role="alert" className="text-sm text-bad">
          {problem}
        </p>
      )}
      <FormError error={send.error} />
    </div>
  );
}
