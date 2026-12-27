"use client";

import { BranchField } from "@/components/choices";
import {
  DateField,
  Dialog,
  FormActions,
  fieldErrors,
  SelectField,
  TextField,
} from "@/components/ui";
import { api } from "@/lib/api";
import { formObject, numberOrNull, startOfDay } from "@/lib/form";
import { isoDate } from "@/lib/format";
import { useSave } from "@/lib/queries";

export function SharesDialog({ onClose }: { onClose: () => void }) {
  const save = useSave((body: object) => api("/fee-shares", { method: "POST", body }));
  const errors = fieldErrors(save.error);
  return (
    <Dialog title="قيمة جديدة لقياس الأداء" onClose={onClose}>
      <form
        onSubmit={(event) => {
          const { branchId, isCenter, destinationShare, from } = formObject(event);
          save.mutate(
            {
              branchId: numberOrNull(branchId),
              isCenter: isCenter === "true",
              destinationShare: Number(destinationShare),
              effectiveFrom: startOfDay(from),
            },
            { onSuccess: onClose },
          );
        }}
        className="grid gap-4 sm:grid-cols-2"
      >
        <BranchField every="كل الفروع" error={errors.branchId} />
        <SelectField label="الموقع" name="isCenter">
          <option value="true">مركز المحافظة</option>
          <option value="false">أطراف المحافظة</option>
        </SelectField>
        <TextField
          label="يُحسب لفرع التوصيل (د.ع)"
          name="destinationShare"
          type="number"
          min={0}
          step={250}
          dir="ltr"
          required
          error={errors.destinationShare}
        />
        <DateField
          label="تسري من"
          name="from"
          min={isoDate(1)}
          hint="اتركه فارغاً لتسري الآن"
          error={errors.effectiveFrom}
        />
        <FormActions save={save} label="حفظ" onCancel={onClose} />
      </form>
    </Dialog>
  );
}
