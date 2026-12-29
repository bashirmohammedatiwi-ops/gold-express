"use client";

import { PARCEL_SIZE_LABELS, PARCEL_SIZES, type ParcelSize } from "@dahab/shared";
import { PackageOpen } from "lucide-react";
import { useState } from "react";
import { CheckLine, Panel, PanelTitle, TextField } from "@/components/ui";
import type { OrderValues } from "./order-values";

export function usePacking(start: OrderValues, storeId: number | null) {
  const [pieces, setPieces] = useState(String(start.parcel.pieces ?? 1));
  const [description, setDescription] = useState(
    start.goods?.length ? "" : (start.parcel.description ?? ""),
  );
  const [fragile, setFragile] = useState(start.fragile ?? false);
  const [size, setSize] = useState<ParcelSize | null>(start.parcelSize ?? null);
  const [channel, setChannel] = useState<{ storeId: number | null; id: number | null }>({
    storeId,
    id: null,
  });
  // إذا بدّل المتجر لا ينتقل اختيار القناة إلى متجر آخر ولا يعود من نفسه.
  if (channel.storeId !== storeId) setChannel({ storeId, id: null });
  return {
    pieces,
    setPieces,
    description,
    setDescription,
    fragile,
    setFragile,
    size,
    setSize,
    channelId: channel.id,
    choose: (id: number | null) => setChannel({ storeId, id }),
  };
}
export type Packing = ReturnType<typeof usePacking>;

export function PackingPanel({
  packing: p,
  describes,
  errors,
  many,
}: {
  packing: Packing;
  describes: boolean;
  errors: Record<string, string>;
  many: boolean;
}) {
  return (
    <Panel>
      <PanelTitle>تفاصيل الطرد</PanelTitle>
      <div className="grid items-start gap-4 px-5 pb-5">
        <div className="grid items-start gap-3 sm:grid-cols-[8rem_minmax(0,1fr)]">
          <TextField
            type="number"
            name="pieces"
            min={1}
            max={999}
            dir="ltr"
            required
            label="عدد القطع"
            value={p.pieces}
            onChange={(e) => p.setPieces(e.target.value)}
            error={errors.pieces}
          />
          {describes && (
            <TextField
              label="ما في الطرد"
              name="description"
              placeholder="وصف مختصر للبضاعة"
              maxLength={300}
              value={p.description}
              onChange={(e) => p.setDescription(e.target.value)}
              error={errors.description}
            />
          )}
        </div>
        <div className="grid items-center gap-3 sm:grid-cols-[1fr_auto]">
          <fieldset className="min-w-0">
            <legend className="mb-1 text-sm font-semibold">حجم الطرد</legend>
            <div className="grid grid-cols-4 gap-1 rounded-control bg-sand p-1">
              {[null, ...PARCEL_SIZES].map((size) => (
                <button
                  key={size ?? "empty"}
                  type="button"
                  className="min-h-11 rounded-field px-1 text-sm font-semibold aria-pressed:bg-panel aria-pressed:text-link aria-pressed:shadow-ticket"
                  aria-pressed={p.size === size}
                  onClick={() => p.setSize(size)}
                >
                  {size ? PARCEL_SIZE_LABELS[size] : "غير محدد"}
                </button>
              ))}
            </div>
          </fieldset>
          <div className="sm:mt-6">
            <CheckLine checked={p.fragile} onChange={p.setFragile}>
              قابل للكسر
            </CheckLine>
          </div>
        </div>
        {p.fragile && (
          <div role="status" className="flex items-center gap-2 text-sm font-semibold text-link">
            <PackageOpen className="size-5 shrink-0" aria-hidden />
            يظهر تنبيه الكسر على الملصق وللمندوب.
          </div>
        )}
        {many && (
          <p className="text-sm text-muted">
            القطع والوصف للطرد الأول. الحجم وتنبيه الكسر لكل الطرود عند الإنشاء.
          </p>
        )}
      </div>
    </Panel>
  );
}
