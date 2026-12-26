"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ChooseOption, GovernorateField, NamedOptions } from "@/components/choices";
import { SelectField, TextField } from "@/components/ui";
import { areasQuery, merchantQuery } from "@/lib/queries";

/** ما يُقرأ من ملصق القطعة القديم. لا يكون في الدفتر لأن الملف لم يذكرها مفتوحة */
export function LabelFields({
  merchantId,
  errors,
}: {
  /** null قبل اختيار التاجر */
  merchantId: number | null;
  /** أخطاء حقول shipment */
  errors: Record<string, string>;
}) {
  const [governorate, setGovernorate] = useState("");
  const areas = useQuery(areasQuery).data ?? [];
  const merchant = useQuery({ ...merchantQuery(merchantId ?? 0), enabled: merchantId !== null });
  const stores = merchant.data?.stores.filter(({ isActive }) => isActive) ?? [];
  const of = (field: string) => errors[`shipment.${field}`];
  return (
    <>
      {stores.length > 1 && (
        <SelectField label="المتجر" name="storeId" defaultValue="" error={of("storeId")}>
          <option value="">غير معروف</option>
          <NamedOptions items={stores} />
        </SelectField>
      )}
      <TextField
        label="هاتف الزبون"
        name="recipientPhone"
        type="tel"
        dir="ltr"
        required
        error={of("recipientPhone")}
      />
      <TextField label="اسم الزبون (اختياري)" name="recipientName" error={of("recipientName")} />
      <GovernorateField
        value={governorate}
        onChange={(event) => setGovernorate(event.target.value)}
      />
      <SelectField
        key={governorate}
        label="المنطقة"
        name="areaId"
        required
        defaultValue=""
        disabled={!governorate}
        error={of("areaId")}
      >
        <ChooseOption />
        <NamedOptions
          items={areas.filter((area) => area.governorate === governorate && area.isActive)}
        />
      </SelectField>
      <TextField label="العنوان وأقرب نقطة دالة" name="address" required error={of("address")} />
      <div className="grid grid-cols-2 gap-4">
        <TextField
          label="القطع"
          name="pieces"
          type="number"
          min={1}
          max={99}
          defaultValue={1}
          required
          error={of("pieces")}
        />
        <TextField
          label="زيارات سابقة"
          name="visits"
          type="number"
          min={0}
          max={20}
          defaultValue={0}
          required
          error={of("visits")}
        />
      </div>
    </>
  );
}

export const labelOf = (fields: Record<string, string>) => ({
  storeId: fields.storeId ? Number(fields.storeId) : null,
  recipientName: fields.recipientName || null,
  recipientPhone: fields.recipientPhone,
  areaId: Number(fields.areaId),
  address: fields.address,
  pieces: Number(fields.pieces),
  visits: Number(fields.visits),
});
