"use client";

import { STATION_KIND_LABELS, type Station } from "@dahab/shared";
import { BranchField, LabelOptions } from "@/components/choices";
import { Dialog, FormActions, fieldErrors, SelectField, TextField } from "@/components/ui";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { useSave } from "@/lib/queries";

export function StationDialog({
  station,
  branchId,
  onClose,
}: {
  station: Station | null;
  /** يُحدد من صفحة الفرع، ويُختار في صفحة كل المحطات */
  branchId?: number;
  onClose: () => void;
}) {
  const save = useSave((body: object) =>
    api(station ? `/stations/${station.id}` : "/stations", {
      method: station ? "PATCH" : "POST",
      body,
    }),
  );
  const errors = fieldErrors(save.error);
  return (
    <Dialog
      title={station ? `تعديل ${station.name}` : "محطة جديدة"}
      description="المحطة مكان عمل داخل فرع. تتبعه في كل شيء، ولا حساب مالي لها."
      onClose={onClose}
    >
      <form
        onSubmit={(event) => {
          const { isActive, branchId: chosen, ...fields } = formObject(event);
          save.mutate(
            {
              ...fields,
              ...(station
                ? { isActive: isActive === "true" }
                : { branchId: branchId ?? Number(chosen) }),
            },
            { onSuccess: onClose },
          );
        }}
        className="grid gap-4 sm:grid-cols-2"
      >
        <TextField
          label="اسم المحطة"
          name="name"
          defaultValue={station?.name}
          required
          error={errors.name}
        />
        <SelectField label="النوع" name="kind" defaultValue={station?.kind} error={errors.kind}>
          <LabelOptions labels={STATION_KIND_LABELS} />
        </SelectField>
        {!station && branchId === undefined && <BranchField error={errors.branchId} />}
        <TextField
          label="العنوان (اختياري)"
          name="address"
          defaultValue={station?.address ?? ""}
          error={errors.address}
        />
        {station && (
          <SelectField label="الحالة" name="isActive" defaultValue={String(station.isActive)}>
            <option value="true">تعمل</option>
            <option value="false">متوقفة</option>
          </SelectField>
        )}
        <FormActions
          save={save}
          label={station ? "حفظ التعديل" : "إضافة المحطة"}
          onCancel={onClose}
        />
      </form>
    </Dialog>
  );
}
