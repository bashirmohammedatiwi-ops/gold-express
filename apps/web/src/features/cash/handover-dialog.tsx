"use client";

import { type NoteCounts, type TransferDetail, totalOf } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ChooseOption, NamedOptions } from "@/components/choices";
import { Dialog, FormActions, fieldErrors, Notice, SelectField } from "@/components/ui";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { cashColleaguesQuery } from "@/lib/money-queries";
import { useSave } from "@/lib/queries";
import { Counted, NoteCounter } from "./note-counter";

/** تسليم الصندوق آخر الدوام: يعدّه صاحبه ثم زميله، كل من حسابه */
export function HandoverDialog({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const colleagues = useQuery(cashColleaguesQuery);
  const [notes, setNotes] = useState<NoteCounts>({});
  const save = useSave((receiverId: string | undefined) =>
    api<TransferDetail>("/cash-handovers", { method: "POST", body: { receiverId, notes } }),
  );
  const errors = fieldErrors(save.error);
  return (
    <Dialog title="تسليم الصندوق" description="عدّه كاملاً، ثم يعدّه زميلك من حسابه" onClose={onClose}>
      <form
        onSubmit={(event) =>
          save.mutate(formObject(event).receiverId, {
            onSuccess: ({ id }) => router.push(`/remit/${id}`),
          })
        }
        className="grid gap-4"
      >
        <SelectField
          key={colleagues.data?.length}
          label="من يستلمه؟"
          name="receiverId"
          required
          defaultValue=""
          error={errors.receiverId}
        >
          <ChooseOption />
          <NamedOptions items={colleagues.data ?? []} />
        </SelectField>
        {colleagues.data?.length === 0 && (
          <Notice tone="warn">لا يوجد في الفرع موظف نقد آخر.</Notice>
        )}
        <NoteCounter notes={notes} onChange={setNotes} />
        <Counted total={totalOf(notes)} />
        {errors.notes && <Notice tone="bad">{errors.notes}</Notice>}
        <FormActions save={save} label="ثبّت العدّ" onCancel={onClose} />
      </form>
    </Dialog>
  );
}
