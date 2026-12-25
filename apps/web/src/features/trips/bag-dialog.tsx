"use client";

import { DestinationField } from "@/components/choices";
import { Dialog, FormActions, fieldErrors } from "@/components/ui";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { useSave } from "@/lib/queries";

export function BagDialog({
  fromBranchId,
  onOpened,
  onClose,
}: {
  fromBranchId: number;
  onOpened: (bagId: number) => void;
  onClose: () => void;
}) {
  const save = useSave((toBranchId: number) =>
    api<{ id: number }>("/bags", { method: "POST", body: { fromBranchId, toBranchId } }),
  );
  return (
    <Dialog title="كيس جديد" description="يُكتب عليه رقمه، ويُغلق عند إنهاء المسح" onClose={onClose}>
      <form
        onSubmit={(event) =>
          save.mutate(Number(formObject(event).toBranchId), {
            onSuccess: ({ id }) => {
              onClose();
              onOpened(id);
            },
          })
        }
        className="grid gap-4"
      >
        <DestinationField from={fromBranchId} error={fieldErrors(save.error).toBranchId} />
        <FormActions save={save} label="ابدأ تعبئته" onCancel={onClose} />
      </form>
    </Dialog>
  );
}
