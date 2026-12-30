"use client";

import type { TransferDetail } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { ChooseOption, NamedOptions } from "@/components/choices";
import { Dialog, fieldErrors, Notice, SelectField } from "@/components/ui";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { cashColleaguesQuery } from "@/lib/money-queries";
import { useMoneyReader } from "@/lib/money-reader";
import { useMe, useSave } from "@/lib/queries";
import { CountActions, useBanknotes } from "./note-counter";

/** تسليم الصندوق آخر الدوام: يعدّه صاحبه ثم زميله، كل من حسابه */
export function HandoverDialog({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const colleagues = useQuery(cashColleaguesQuery(useMoneyReader()));
  const { notes, fields, total } = useBanknotes();
  const valid = colleagues.isSuccess && total !== undefined && total > 0;
  const expectedUserId = useMe().id;
  const save = useSave((receiverId: string | undefined) =>
    api<TransferDetail>("/cash-handovers", {
      expectedUserId,
      method: "POST",
      body: { receiverId, notes },
    }),
  );
  const errors = fieldErrors(save.error);
  return (
    <Dialog title="تسليم الصندوق" description="عدّه كاملاً، ثم يعدّه زميلك من حسابه" onClose={onClose}>
      <form
        onSubmit={(event) => {
          const { receiverId } = formObject(event);
          if (valid && notes)
            save.mutate(receiverId, {
              onSuccess: ({ id }) => router.push(`/remit/${id}`),
            });
        }}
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
          <NamedOptions items={colleagues.isSuccess ? colleagues.data : []} />
        </SelectField>
        {colleagues.isError && (
          <Notice tone="warn">تعذّر التحقق من موظفي النقد. أعد فتح النموذج.</Notice>
        )}
        {colleagues.isSuccess && colleagues.data.length === 0 && (
          <Notice tone="warn">لا يوجد في الفرع موظف نقد آخر.</Notice>
        )}
        {fields}
        {total === 0 && (
          <p className="text-sm text-muted">اكتب عدد الأوراق لتسليم مبلغ أكبر من صفر.</p>
        )}
        {errors.notes && <Notice tone="bad">{errors.notes}</Notice>}
        <CountActions save={save} invalid={!valid} onCancel={onClose} />
      </form>
    </Dialog>
  );
}
