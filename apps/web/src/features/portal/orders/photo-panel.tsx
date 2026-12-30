"use client";

import { type GoodsAsked, needsGoodsPhoto, PHOTO_LIMITS } from "@dahab/shared";
import { Panel } from "@/components/ui";
import type { MoreParcels } from "@/features/shipments/use-more-parcels";
import { numberOrNull } from "@/lib/form";
import { PhotoPicker, type usePickedPhotos } from "../photos/photo-picker";
import type { Amounts } from "./order-values";

/** صورة البضاعة قبل أن نستلمها. لازمة إذا طلبها فرعنا لأي طرد من الطلب */
export function PhotoPanel({
  asked,
  amounts: { isWritten, codAmount, value },
  more,
  picked,
  error,
}: {
  asked: GoodsAsked;
  amounts: Amounts;
  more: MoreParcels;
  picked: ReturnType<typeof usePickedPhotos>;
  error: string | undefined;
}) {
  const first = { codAmount, declaredValue: numberOrNull(value) };
  const isNeeded = isWritten && (needsGoodsPhoto(asked, first) || more.needsPhoto(asked));
  return (
    <Panel className="grid gap-2 p-5">
      <PhotoPicker
        picked={picked}
        label={`صورة البضاعة${isNeeded ? "" : " (اختياري)"}`}
        most={PHOTO_LIMITS.perParcel}
      />
      {error ? (
        <p role="alert" className="text-sm text-bad">
          {error}
        </p>
      ) : (
        <p className="text-sm text-muted">تثبت حالها قبل أن نستلمها، فتحفظ حقك إذا تلفت</p>
      )}
    </Panel>
  );
}
