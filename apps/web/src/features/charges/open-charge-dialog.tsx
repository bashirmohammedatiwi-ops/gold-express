"use client";

import { type CaseDetail, type CasePerson, CHARGE_FAULTS } from "@dahab/shared";
import { useState } from "react";
import { ChooseOption, LabelOptions } from "@/components/choices";
import { Dialog, FormActions, fieldErrors, Notice, SelectField, TextArea } from "@/components/ui";
import { PersonPicker } from "@/features/cases/person-picker";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { formatNumber } from "@/lib/format";
import { useSave } from "@/lib/queries";

/** بداية الإجراء. نقص النقد على صاحبه، والتعويض على من ثبت عليه */
export function OpenChargeDialog({ item, onClose }: { item: CaseDetail; onClose: () => void }) {
  const [person, setPerson] = useState<CasePerson>();
  const { chargeable, heldByName, kind } = item;
  const save = useSave((written: Record<string, string>) =>
    api(`/cases/${item.id}/charges`, {
      method: "POST",
      body: { ...written, userId: isFixed ? chargeable?.userId : person?.id },
    }),
  );
  if (!chargeable) return null;
  const isFixed = kind === "cash_shortage";
  const errors = fieldErrors(save.error);
  return (
    <Dialog
      title="خصم على موظف"
      description={[isFixed && heldByName, `${formatNumber(chargeable.value)} د.ع`]
        .filter(Boolean)
        .join("، ")}
      onClose={onClose}
    >
      <form
        onSubmit={(event) => save.mutate(formObject(event), { onSuccess: onClose })}
        className="grid gap-4"
      >
        <Notice tone="neutral">
          الأصل أن الشركة تتحمل. الخطأ البسيط وما لا يُعرف سببه لا يُخصم من أحد.
        </Notice>
        {!isFixed && (
          <PersonPicker
            purpose="charge"
            label="على من؟"
            value={person}
            onChange={setPerson}
            error={errors.userId}
          />
        )}
        <SelectField
          label="ماذا ثبت عليه؟"
          name="ground"
          required
          defaultValue=""
          error={errors.ground}
        >
          <ChooseOption />
          <LabelOptions labels={CHARGE_FAULTS} />
        </SelectField>
        <TextArea
          label="ما حدث، ودليله"
          hint="يصله كما تكتبه، وله يومان ليرد"
          name="reason"
          required
          error={errors.reason}
        />
        <FormActions save={save} label="أبلغه بالسبب" onCancel={onClose} />
      </form>
    </Dialog>
  );
}
