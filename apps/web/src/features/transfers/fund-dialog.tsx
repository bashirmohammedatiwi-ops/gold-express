"use client";

import type { TransferDetail } from "@dahab/shared";
import { useRouter } from "next/navigation";
import { BranchField } from "@/components/choices";
import { Dialog, FormActions, fieldErrors, TextField } from "@/components/ui";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { useMe, useSave } from "@/lib/queries";

/** الإدارة ترسل نقداً إلى فرع. يعدّه محاسب الإدارة، ثم يعدّه الفرع عند وصوله */
export function FundDialog({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const expectedUserId = useMe().id;
  const save = useSave(({ branchId, amount }: Record<string, string>) =>
    api<TransferDetail>("/cash-transfers", {
      expectedUserId,
      method: "POST",
      body: { kind: "fund", branchId: Number(branchId), amount: Number(amount) },
    }),
  );
  const errors = fieldErrors(save.error);
  return (
    <Dialog title="تمويل فرع" description="نقد من صندوق الإدارة إلى الفرع" onClose={onClose}>
      <form
        onSubmit={(event) =>
          save.mutate(formObject(event), { onSuccess: ({ id }) => router.push(`/remit/${id}`) })
        }
        className="grid gap-4"
      >
        <BranchField error={errors.branchId} />
        <TextField
          label="المبلغ"
          name="amount"
          type="number"
          inputMode="numeric"
          min={250}
          step={250}
          dir="ltr"
          required
          error={errors.amount}
        />
        <FormActions save={save} label="اعتمد التمويل" onCancel={onClose} />
      </form>
    </Dialog>
  );
}
