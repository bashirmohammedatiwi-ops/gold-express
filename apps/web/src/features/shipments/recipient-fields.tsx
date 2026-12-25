"use client";

import type { Phones, Shipment } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { GovernorateField, NamedOptions } from "@/components/choices";
import { SelectField, TextField } from "@/components/ui";
import { numberOrNull } from "@/lib/form";
import { areasQuery } from "@/lib/queries";
import { FeeHint, type Sender } from "./fee-hint";

/** الزبون والعنوان */
export function RecipientFields({
  shipment,
  phones,
  errors,
  sender,
  onAreaChange,
}: {
  shipment?: Shipment;
  phones?: Phones;
  errors: Record<string, string>;
  /** لعرض الأجرة قبل الحفظ */
  sender: Sender | undefined;
  onAreaChange?: (areaId: number | null) => void;
}) {
  const areas = useQuery(areasQuery).data ?? [];
  const [governorate, setGovernorate] = useState<string>(shipment?.governorate ?? "");
  const [areaId, setAreaId] = useState(shipment?.areaId?.toString() ?? "");
  const choices = areas.filter(
    (area) => area.governorate === governorate && (area.isActive || String(area.id) === areaId),
  );
  const chooseArea = (next: string) => {
    setAreaId(next);
    onAreaChange?.(numberOrNull(next));
  };
  return (
    <>
      <TextField
        label="هاتف الزبون"
        name="recipientPhone"
        type="tel"
        dir="ltr"
        defaultValue={phones?.phone}
        placeholder="0770 123 4567"
        required
        error={errors.recipientPhone}
      />
      <TextField
        label="هاتف ثانٍ (اختياري)"
        name="recipientPhone2"
        type="tel"
        dir="ltr"
        defaultValue={phones?.phone2 ?? ""}
        error={errors.recipientPhone2}
      />
      <TextField
        label="اسم الزبون (اختياري)"
        name="recipientName"
        defaultValue={shipment?.recipientName ?? ""}
        error={errors.recipientName}
      />
      <GovernorateField
        value={governorate}
        onChange={(event) => {
          setGovernorate(event.target.value);
          chooseArea("");
        }}
        error={errors.governorate}
      />
      <SelectField
        label="المنطقة"
        name="areaId"
        value={areaId}
        onChange={(event) => chooseArea(event.target.value)}
        disabled={!governorate}
        hint={
          areaId ? (
            <FeeHint sender={sender} areaId={Number(areaId)} />
          ) : (
            "إذا لم تعرفها اتركها، وتُحدد لاحقاً قبل التوزيع"
          )
        }
        error={errors.areaId}
      >
        <option value="">غير معروفة الآن</option>
        <NamedOptions items={choices} />
      </SelectField>
      <TextField
        label="العنوان وأقرب نقطة دالة"
        name="address"
        defaultValue={shipment?.address}
        required
        error={errors.address}
      />
    </>
  );
}
