"use client";

import type { Shipment } from "@dahab/shared";
import { SelectField, TextArea, TextField } from "@/components/ui";

/** الطرد والمبلغ */
export function ParcelFields({
  shipment,
  allowOpen,
  errors,
}: {
  shipment?: Shipment;
  allowOpen: boolean;
  errors: Record<string, string>;
}) {
  return (
    <>
      <TextField
        label="المبلغ من الزبون، مع الأجرة (د.ع)"
        name="codAmount"
        type="number"
        min={0}
        step={250}
        dir="ltr"
        defaultValue={shipment?.codAmount}
        required
        hint="اكتب 0 إذا كانت مدفوعة"
        error={errors.codAmount}
      />
      <TextField
        label="قيمة البضاعة (اختياري)"
        name="declaredValue"
        type="number"
        min={0}
        step={250}
        dir="ltr"
        defaultValue={shipment?.declaredValue ?? ""}
        hint="كما يعلنها التاجر، للرجوع إليها عند الضياع أو التلف"
        error={errors.declaredValue}
      />
      <TextField
        label="عدد القطع"
        name="pieces"
        type="number"
        min={1}
        max={999}
        dir="ltr"
        defaultValue={shipment?.pieces ?? 1}
        required
        error={errors.pieces}
      />
      <SelectField
        // يتبع التاجر المختار ما دام المستخدم لم يغيره
        key={String(allowOpen)}
        label="فتح الطرد قبل الدفع"
        name="allowOpen"
        defaultValue={String(shipment?.allowOpen ?? allowOpen)}
      >
        <option value="false">لا يُسمح</option>
        <option value="true">يُسمح</option>
      </SelectField>
      <TextField
        label="وصف البضاعة (اختياري)"
        name="description"
        defaultValue={shipment?.description ?? ""}
        error={errors.description}
      />
      <TextArea
        label="ملاحظة للمندوب (اختياري)"
        name="notes"
        defaultValue={shipment?.notes ?? ""}
        error={errors.notes}
      />
    </>
  );
}
