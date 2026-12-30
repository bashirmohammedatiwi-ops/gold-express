"use client";

import { COMMISSION_WAY_LABELS, COMMISSION_WAYS, type CommissionWay } from "@dahab/shared";
import { useState } from "react";
import {
  AmountField,
  DateField,
  Dialog,
  FormActions,
  fieldErrors,
  SelectField,
  TextArea,
  TextField,
} from "@/components/ui";
import { api } from "@/lib/api";
import { formObject, startOfDay } from "@/lib/form";
import { isoDate } from "@/lib/format";
import { useSave } from "@/lib/queries";

/** ما اتُّفق عليه للشريك من أجورنا. يُرسل إلى زميل يوافق عليه */
export function CommissionDialog({
  partnerId,
  replaces,
  onClose,
}: {
  partnerId: number;
  /** له عمولة سارية، والجديدة تنهيها */
  replaces: boolean;
  onClose: () => void;
}) {
  const [way, setWay] = useState<CommissionWay>("per_delivery");
  const save = useSave((body: object) =>
    api(`/merchants/${partnerId}/partner/commissions`, { method: "POST", body }),
  );
  const errors = fieldErrors(save.error);
  const value = { name: "value", min: 1, required: true, error: errors.value };
  return (
    <Dialog
      title={replaces ? "عمولة جديدة للشريك" : "عمولة للشريك"}
      description="نصيبه من أجرتنا عن كل شحنة تُسلَّم لتجاره. لا ينقص مال التاجر ولا يراها"
      onClose={onClose}
    >
      <form
        onSubmit={(event) => {
          const { value: written, startsAt, reason } = formObject(event);
          save.mutate(
            { way, value: Number(written), startsAt: startOfDay(startsAt), reason },
            { onSuccess: onClose },
          );
        }}
        className="grid gap-4"
      >
        <SelectField
          label="كيف تُحسب؟"
          name="way"
          value={way}
          onChange={(event) => setWay(event.target.value as CommissionWay)}
        >
          {COMMISSION_WAYS.map((one) => (
            <option key={one} value={one}>
              {COMMISSION_WAY_LABELS[one]}
            </option>
          ))}
        </SelectField>
        {way === "percent" ? (
          <TextField
            key={way}
            {...value}
            label="النسبة من مئة"
            type="number"
            max={100}
            dir="ltr"
            hint="من 5,000 د.ع مثلاً تعطيه 10 نصيباً قدره 500"
          />
        ) : (
          <AmountField
            key={way}
            {...value}
            label="المبلغ عن كل شحنة (د.ع)"
            hint="لا يأخذ أكثر من أجرة الشحنة"
          />
        )}
        <DateField
          label="تبدأ يوم (اختياري)"
          name="startsAt"
          min={isoDate(1)}
          hint={`اتركه فارغاً لتبدأ مع الموافقة. تسري على ما يُنشأ بعد بدايتها${replaces ? "، وتنتهي السارية عندها" : ""}`}
          error={errors.startsAt}
        />
        <TextArea label="على أي أساس اتفقتم؟" name="reason" required error={errors.reason} />
        <FormActions save={save} label="أرسلها للموافقة" onCancel={onClose} />
      </form>
    </Dialog>
  );
}
