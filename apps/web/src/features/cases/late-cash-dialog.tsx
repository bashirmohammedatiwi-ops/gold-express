"use client";

import type { CaseDetail } from "@dahab/shared";
import { Dialog, FormActions, fieldErrors, Notice, TextArea, TextField } from "@/components/ui";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { formatNumber } from "@/lib/format";
import { useSave } from "@/lib/queries";

/** نقد نقص حُسم ثم وُجد. ما تحمّله الموظف يسقط أولاً */
export function LateCashDialog({ item, onClose }: { item: CaseDetail; onClose: () => void }) {
  const remaining = item.lateCash ?? 0;
  const save = useSave(({ amount, note }: Record<string, string>) =>
    api(`/cases/${item.id}/late-cash`, {
      method: "POST",
      body: { amount: Number(amount || 0), remaining, note },
    }),
  );
  const errors = fieldErrors(save.error);
  return (
    <Dialog
      title="وصل نقدها بعد حسمها"
      description={`${item.heldByName ?? ""}، نقص ${formatNumber(remaining)} د.ع`}
      onClose={onClose}
    >
      <form
        onSubmit={(event) => save.mutate(formObject(event), { onSuccess: onClose })}
        className="grid gap-4"
      >
        <TextField
          label="المبلغ الذي وصل، د.ع"
          name="amount"
          type="number"
          inputMode="numeric"
          min={250}
          max={remaining}
          required
          dir="ltr"
          error={errors.amount}
        />
        <Notice tone="neutral">
          عُدّه أولاً. يدخل صندوقك، ويسقط عن الموظف ما تحمّله منه، ويعود إليه ما دفعه.
        </Notice>
        <TextArea label="أين وُجد؟" name="note" required error={errors.note} />
        <FormActions save={save} label="استلمته" onCancel={onClose} />
      </form>
    </Dialog>
  );
}
