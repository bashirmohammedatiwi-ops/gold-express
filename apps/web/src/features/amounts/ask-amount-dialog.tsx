"use client";

import { AMOUNT_KINDS, AMOUNT_REASONS, type AmountKind, CASH_STEP } from "@dahab/shared";
import { useState } from "react";
import { ChooseOption, LabelOptions } from "@/components/choices";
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

/** ما يريده الزبون: سعر أقل، أو قسم منها، أو تبديل. لا يتغير شيء حتى يوافق التاجر */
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
  // المدفوعة لا ينقص مبلغها، وقد يرجع قسم منها
  const kinds = Object.entries(AMOUNT_KINDS).filter(([kind]) => current > 0 || kind !== "amount");
  const [kind, setKind] = useState(kinds[0]?.[0] as AmountKind);
  const save = useSave(({ amount, reason, note, pieces, what }: Record<string, string>) =>
    api(`/shipments/${number}/amounts`, {
      method: "POST",
      body: {
        ...{ requestId, amount: Number(amount), note: note || null },
        ...(kind === "amount" ? { reason } : { back: { kind, pieces: Number(pieces), what } }),
      },
    }),
  );
  const errors = fieldErrors(save.error);
  return (
    <Dialog title="ماذا يريد الزبون؟" description={`الشحنة ${number}`} onClose={onClose}>
      <form
        onSubmit={(event) => save.mutate(formObject(event), { onSuccess: onClose })}
        className="grid gap-4"
      >
        <SelectField
          label="الزبون"
          value={kind}
          onChange={(event) => setKind(event.target.value as AmountKind)}
        >
          <LabelOptions labels={Object.fromEntries(kinds)} />
        </SelectField>
        {kind !== "amount" && (
          <>
            <TextField
              label="ما الذي يرجع إلى التاجر؟"
              name="what"
              placeholder="قميص أزرق وحذاء"
              required
              error={errors["back.what"]}
            />
            <TextField
              label="كم قطعة ترجع؟"
              name="pieces"
              type="number"
              min={1}
              max={99}
              defaultValue={1}
              dir="ltr"
              required
              error={errors["back.pieces"]}
            />
          </>
        )}
        <TextField
          label="ما يدفعه الزبون (د.ع)"
          name="amount"
          type="number"
          min={0}
          max={kind === "swap" ? undefined : Math.max(0, current - CASH_STEP)}
          step={CASH_STEP}
          dir="ltr"
          required
          hint={`المبلغ الآن ${formatMoney(current)}`}
          error={errors.amount}
        />
        {kind === "amount" && (
          <SelectField label="لماذا؟" name="reason" required defaultValue="" error={errors.reason}>
            <ChooseOption />
            <LabelOptions labels={AMOUNT_REASONS} />
          </SelectField>
        )}
        <TextArea label="ملاحظة للتاجر (اختياري)" name="note" error={errors.note} />
        <FormActions save={save} label="اطلب موافقة التاجر" onCancel={onClose} />
      </form>
    </Dialog>
  );
}
