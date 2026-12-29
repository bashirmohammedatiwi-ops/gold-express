"use client";

import type { GoodsAsked } from "@dahab/shared";
import { SelectField, TextArea, TextField } from "@/components/ui";
import { formatMoney } from "@/lib/format";
import type { ParcelValues } from "./shipment-input";

export const neededWithin = ({ from, to }: GoodsAsked) =>
  `لازمة إذا كان المبلغ من ${formatMoney(from)} إلى ${formatMoney(to)}`;

/** الطرد والمبلغ */
export function ParcelFields({
  values = {},
  allowOpen,
  asked,
  errors,
}: {
  values?: ParcelValues;
  allowOpen: boolean;
  /** ما يطلبه فرع المصدر عند الإضافة. التعديل بعدها لا يُسأل عنه */
  asked?: GoodsAsked | undefined;
  errors: Record<string, string>;
}) {
  const value = asked?.value ?? "optional";
  return (
    <>
      <TextField
        label="المبلغ من الزبون، مع الأجرة (د.ع)"
        name="codAmount"
        type="number"
        min={0}
        step={250}
        dir="ltr"
        defaultValue={values.codAmount ?? ""}
        required
        hint="اكتب 0 إذا كانت مدفوعة"
        error={errors.codAmount}
      />
      {value !== "off" && (
        <TextField
          label={value === "optional" ? "قيمة البضاعة (اختياري)" : "قيمة البضاعة"}
          name="declaredValue"
          type="number"
          min={0}
          step={250}
          dir="ltr"
          defaultValue={values.declaredValue ?? ""}
          required={value === "required"}
          hint={
            asked && value === "range"
              ? neededWithin(asked)
              : "كما يعلنها التاجر، للرجوع إليها عند الضياع أو التلف"
          }
          error={errors.declaredValue}
        />
      )}
      <TextField
        label="عدد القطع"
        name="pieces"
        type="number"
        min={1}
        max={999}
        dir="ltr"
        defaultValue={values.pieces ?? 1}
        required
        error={errors.pieces}
      />
      <SelectField
        // يتبع التاجر المختار ما دام المستخدم لم يغيره
        key={String(allowOpen)}
        label="فتح الطرد قبل الدفع"
        name="allowOpen"
        defaultValue={String(values.allowOpen ?? allowOpen)}
      >
        <option value="false">لا يُسمح</option>
        <option value="true">يُسمح</option>
      </SelectField>
      <TextField
        label="وصف البضاعة (اختياري)"
        name="description"
        defaultValue={values.description ?? ""}
        error={errors.description}
      />
      <TextArea
        label="ملاحظة للمندوب (اختياري)"
        name="notes"
        defaultValue={values.notes ?? ""}
        error={errors.notes}
      />
    </>
  );
}
