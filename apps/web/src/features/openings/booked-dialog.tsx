"use client";

import type { Opening } from "@dahab/shared";
import { useState } from "react";
import { Dialog, FormActions, fieldErrors, Notice } from "@/components/ui";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { useSave } from "@/lib/queries";
import { AmountField } from "./amount-dialog";
import { PersonField } from "./person-field";

/** رقم الصندوق في الدفتر القديم. يُكتب قبل أن يظهر العدّ، فلا يُنقل عنه */
export function BookedDialog({
  opening: { id },
  box,
  onClose,
}: {
  opening: Opening;
  /** null لصندوق لم يُعدّ بعد، أو مندوب لم يُقفل */
  box: Opening["counts"][number] | null;
  onClose: () => void;
}) {
  const [isCourier, setCourier] = useState(box?.isCourier ?? false);
  const save = useSave(({ userId, booked, commission = "0" }: Record<string, string>) =>
    api(`/openings/${id}/counts/${box?.userId ?? userId}/booked`, {
      method: "PUT",
      body: { booked: Number(booked), commission: Number(commission), isCourier },
    }),
  );
  const errors = fieldErrors(save.error);
  return (
    <Dialog
      title={box ? `رقم الدفتر لصندوق ${box.userName}` : "رقم من الدفتر القديم"}
      description="كما هو في سجلات الإدارة، لا كما يقول الفرع"
      onClose={onClose}
    >
      <form
        onSubmit={(event) => save.mutate(formObject(event), { onSuccess: onClose })}
        className="grid gap-4"
      >
        {!box && (
          <PersonField
            openingId={id}
            error={errors.userId}
            onPick={(person) => setCourier(person?.isCourier ?? false)}
          />
        )}
        {isCourier && (
          <Notice tone="neutral">
            مندوب لم يُقفل قبل النقل. ما بذمته يصير فرقاً باسمه، وعمولته تبقى له.
          </Notice>
        )}
        <AmountField
          label={isCourier ? "ما بذمته، د.ع" : "الرقم في الدفتر القديم، د.ع"}
          name="booked"
          min={0}
          error={errors.booked}
        />
        {isCourier && (
          <AmountField
            label="عمولته التي لم تُدفع، د.ع"
            name="commission"
            min={0}
            defaultValue={0}
            error={errors.commission}
          />
        )}
        <Notice tone="warn">لا يتغير بعد أن يظهر لك العدّ.</Notice>
        <FormActions save={save} label="احفظ الرقم" onCancel={onClose} />
      </form>
    </Dialog>
  );
}
