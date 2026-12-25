"use client";

import type { Area } from "@dahab/shared";
import { BranchField, GovernorateField } from "@/components/choices";
import { Dialog, FormActions, fieldErrors, SelectField, TextField } from "@/components/ui";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { useSave } from "@/lib/queries";

export function AreaDialog({
  area,
  governorate,
  onClose,
}: {
  area: Area | null;
  governorate: string;
  onClose: () => void;
}) {
  const save = useSave((body: object) =>
    api(area ? `/areas/${area.id}` : "/areas", { method: area ? "PATCH" : "POST", body }),
  );
  const errors = fieldErrors(save.error);
  return (
    <Dialog
      title={area ? `تعديل ${area.name}` : "منطقة جديدة"}
      description="المنطقة تحدد أي فرع يوصل، وهل السعر سعر المركز أو الأطراف."
      onClose={onClose}
    >
      <form
        onSubmit={(event) => {
          const { isCenter, isActive, branchId, ...fields } = formObject(event);
          save.mutate(
            {
              ...fields,
              isCenter: isCenter === "true",
              branchId: Number(branchId),
              ...(area ? { isActive: isActive === "true" } : {}),
            },
            { onSuccess: onClose },
          );
        }}
        className="grid gap-4 sm:grid-cols-2"
      >
        <TextField
          label="اسم المنطقة"
          name="name"
          defaultValue={area?.name}
          required
          error={errors.name}
        />
        <GovernorateField
          defaultValue={area?.governorate ?? governorate}
          error={errors.governorate}
        />
        <SelectField label="الموقع" name="isCenter" defaultValue={String(area?.isCenter ?? true)}>
          <option value="true">مركز المحافظة</option>
          <option value="false">أطراف المحافظة</option>
        </SelectField>
        <BranchField label="الفرع الموصّل" defaultValue={area?.branchId} error={errors.branchId} />
        {area && (
          <SelectField
            label="الحالة"
            name="isActive"
            defaultValue={String(area.isActive)}
            hint="عند الإيقاف لا تُقبل شحنات جديدة إليها. الشحنات القديمة لا تتأثر."
          >
            <option value="true">نوصل لها</option>
            <option value="false">متوقفة</option>
          </SelectField>
        )}
        <FormActions
          save={save}
          label={area ? "حفظ التعديل" : "إضافة المنطقة"}
          onCancel={onClose}
        />
      </form>
    </Dialog>
  );
}
