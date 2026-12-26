"use client";

import { AMOUNT_REASON_CODES, AMOUNT_REASONS, CASH_STEP } from "@dahab/shared";
import { useState } from "react";
import { ChooseOption } from "@/components/choices";
import {
  Dialog,
  FormActions,
  fieldErrors,
  SelectField,
  TextArea,
  TextField,
} from "@/components/ui";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { formatMoney } from "@/lib/format";
import { useSave } from "@/lib/queries";

/** ما يعرضه الزبون. لا يتغير المبلغ حتى يوافق التاجر */
export function AskAmountDialog({
  number,
  current,
  onClose,
}: {
  number: string;
  current: number;
  onClose: () => void;
}) {
  const [requestId] = useState(() => crypto.randomUUID());
  const save = useSave(({ amount, reason, note }: Record<string, string>) =>
    api(`/shipments/${number}/amounts`, {
      method: "POST",
      body: { requestId, amount: Number(amount), reason, note: note || null },
    }),
  );
  const errors = fieldErrors(save.error);
  return (
    <Dialog title="طلب مبلغ أقل" description={`الشحنة ${number}`} onClose={onClose}>
      <form
        onSubmit={(event) => save.mutate(formObject(event), { onSuccess: onClose })}
        className="grid gap-4"
      >
        <TextField
          label="ما يدفعه الزبون (د.ع)"
          name="amount"
          type="number"
          min={0}
          max={current - CASH_STEP}
          step={CASH_STEP}
          dir="ltr"
          required
          hint={`المبلغ الآن ${formatMoney(current)}`}
          error={errors.amount}
        />
        <SelectField label="لماذا؟" name="reason" required defaultValue="" error={errors.reason}>
          <ChooseOption />
          {AMOUNT_REASON_CODES.map((code) => (
            <option key={code} value={code}>
              {AMOUNT_REASONS[code]}
            </option>
          ))}
        </SelectField>
        <TextArea label="ملاحظة للتاجر (اختياري)" name="note" error={errors.note} />
        <FormActions save={save} label="اطلب موافقة التاجر" onCancel={onClose} />
      </form>
    </Dialog>
  );
}
