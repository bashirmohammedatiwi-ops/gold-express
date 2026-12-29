"use client";

import { useQuery } from "@tanstack/react-query";
import { useRef } from "react";
import { ChooseOption, NamedOptions } from "@/components/choices";
import { Dialog, FormActions, fieldErrors, ListState, SelectField } from "@/components/ui";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { useSave } from "@/lib/queries";
import { branchNamesQuery } from "@/lib/work-queries";

export function BagDialog({
  fromBranchId,
  paused,
  onOpened,
  onClose,
}: {
  fromBranchId: number;
  paused: boolean;
  onOpened: (bagId: number) => void;
  onClose: () => void;
}) {
  const names = useQuery(branchNamesQuery);
  const choices = names.isSuccess ? names.data.filter((b) => b.id !== fromBranchId) : [];
  const locked = useRef(false);
  const save = useSave((toBranchId: number) =>
    api<{ id: number }>("/bags", { method: "POST", body: { fromBranchId, toBranchId } }),
  );
  const disabled =
    paused || save.isPending || names.isFetching || names.isPaused || !choices.length;
  return (
    <Dialog
      title="كيس جديد"
      description="يُكتب عليه رقمه، ويُغلق عند إنهاء المسح"
      onClose={onClose}
      dismissable={!save.isPending}
    >
      <form
        onSubmit={(event) => {
          const to = Number(formObject(event).toBranchId);
          if (disabled || locked.current || !choices.some((b) => b.id === to)) return;
          locked.current = true;
          save.mutate(to, {
            onError: () => {
              locked.current = false;
            },
            onSuccess: ({ id }) => {
              onClose();
              onOpened(id);
            },
          });
        }}
        className="grid gap-4"
      >
        {choices.length > 0 && (
          <SelectField
            label="إلى فرع"
            name="toBranchId"
            defaultValue=""
            required
            disabled={disabled}
            error={fieldErrors(save.error).toBranchId}
          >
            <ChooseOption />
            <NamedOptions items={choices} />
          </SelectField>
        )}
        <ListState query={names} empty={!choices.length} emptyText="لا يوجد فرع آخر متاح حالياً." />
        <FormActions
          save={save}
          disabled={disabled}
          label="ابدأ تعبئته"
          {...(!save.isPending && { onCancel: onClose })}
        />
      </form>
    </Dialog>
  );
}
