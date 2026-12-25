"use client";

import { GOVERNORATES } from "@dahab/shared";
import { BranchField } from "@/components/choices";
import { Button, Dialog, FormActions, fieldErrors, Notice, TextField } from "@/components/ui";
import { api } from "@/lib/api";
import { formObject, numberOrNull } from "@/lib/form";
import { useSave } from "@/lib/queries";
import { type Destination, zoneLabel } from "./destination-grid";

export type FloorTarget = { minFee: number | undefined } & (
  | ({ kind: "delivery" } & Destination)
  | { kind: "return" }
);

export function FloorDialog({ target, onClose }: { target: FloorTarget; onClose: () => void }) {
  const save = useSave((body: object) =>
    api<{ waits: boolean }>("/price-floors", { method: "PUT", body }),
  );
  const errors = fieldErrors(save.error);
  const title =
    target.kind === "return"
      ? "أقل أجرة للراجع"
      : `أقل سعر: ${GOVERNORATES[target.governorate]}، ${zoneLabel(target.isCenter)}`;
  if (save.data?.waits) {
    return (
      <Dialog title="ينتظر موافقة شخص ثانٍ" onClose={onClose}>
        <Notice tone="warn">
          إنزال الحد يسمح بأسعار كانت تحتاج موافقة، لذلك يبقى الحد الحالي حتى يوافق شخص آخر من
          الإدارة العامة من هذه الصفحة.
        </Notice>
        <Button onClick={onClose}>فهمت</Button>
      </Dialog>
    );
  }
  return (
    <Dialog title={title} onClose={onClose}>
      <form
        onSubmit={(event) => {
          const { minFee, originBranchId } = formObject(event);
          const body =
            target.kind === "return"
              ? { kind: target.kind, minFee: Number(minFee) }
              : {
                  kind: target.kind,
                  governorate: target.governorate,
                  isCenter: target.isCenter,
                  originBranchId: numberOrNull(originBranchId),
                  minFee: Number(minFee),
                };
          save.mutate(body, { onSuccess: ({ waits }) => waits || onClose() });
        }}
        className="grid gap-4 sm:grid-cols-2"
      >
        <TextField
          label="أقل سعر (د.ع)"
          name="minFee"
          type="number"
          min={0}
          step={250}
          dir="ltr"
          defaultValue={target.minFee}
          required
          error={errors.minFee}
        />
        {target.kind === "delivery" && (
          <BranchField
            label="من فرع"
            name="originBranchId"
            every="كل الفروع"
            hint="حد الفرع يغلب حد كل الفروع"
            error={errors.originBranchId}
          />
        )}
        <FormActions save={save} label="حفظ الحد" onCancel={onClose} />
      </form>
    </Dialog>
  );
}
