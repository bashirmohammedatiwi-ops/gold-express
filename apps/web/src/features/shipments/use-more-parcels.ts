"use client";

import { type GoodsAsked, needsGoodsPhoto } from "@dahab/shared";
import { useState } from "react";
import { numberOrNull } from "@/lib/form";

/** طرد بعد الأول، كما يُكتب في حقوله */
export interface MoreParcel {
  id: string;
  codAmount: string;
  declaredValue: string;
  pieces: string;
  description: string;
}
const EMPTY = { codAmount: "", declaredValue: "", pieces: "1", description: "" };

/** بقية طرود الطلب بعد أولها. فارغة لأكثر الشحنات */
export function useMoreParcels() {
  const [parcels, setParcels] = useState<readonly MoreParcel[]>([]);
  const goods = parcels.map((parcel) => ({
    codAmount: Number(parcel.codAmount),
    declaredValue: numberOrNull(parcel.declaredValue),
  }));
  return {
    parcels,
    add: () => setParcels([...parcels, { id: crypto.randomUUID(), ...EMPTY }]),
    write: (id: string, now: Partial<MoreParcel>) =>
      setParcels(parcels.map((parcel) => (parcel.id === id ? { ...parcel, ...now } : parcel))),
    remove: (id: string) => setParcels(parcels.filter((parcel) => parcel.id !== id)),
    /** يبدأ من جديد، أو يعود إلى ما كُتب */
    reset: (to: readonly MoreParcel[] = []) => setParcels(to),
    /** ما يدفعه الزبون عنها كلها */
    sum: goods.reduce((sum, { codAmount }) => sum + codAmount, 0),
    needsPhoto: (asked: GoodsAsked) => goods.some((one) => needsGoodsPhoto(asked, one)),
    /** كما يرسلها النموذج */
    body: parcels.map(({ pieces, description }, i) => ({
      codAmount: goods[i]?.codAmount ?? 0,
      declaredValue: goods[i]?.declaredValue ?? null,
      pieces: Number(pieces),
      description: description || null,
    })),
  };
}
export type MoreParcels = ReturnType<typeof useMoreParcels>;
