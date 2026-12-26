"use client";

import { type Branch, emergencyPhoneOf } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import type { FormEvent } from "react";
import { GovernorateField, NamedOptions } from "@/components/choices";
import { Dialog, FormActions, fieldErrors, SelectField, TextField } from "@/components/ui";
import { api } from "@/lib/api";
import { formObject, numberOrNull } from "@/lib/form";
import { regionsQuery, useSave } from "@/lib/queries";

export function BranchDialog({ branch, onClose }: { branch: Branch | null; onClose: () => void }) {
  const regions = useQuery(regionsQuery).data;
  const save = useSave((body: object) =>
    api(branch ? `/branches/${branch.id}` : "/branches", {
      method: branch ? "PATCH" : "POST",
      body,
    }),
  );
  const errors = fieldErrors(save.error);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    const { regionId, isActive, isHandoverOnly, ...fields } = formObject(event);
    save.mutate(
      {
        ...fields,
        regionId: numberOrNull(regionId),
        ...(branch
          ? { isActive: isActive === "true" }
          : { isHandoverOnly: isHandoverOnly === "true" }),
      },
      { onSuccess: onClose },
    );
  };
  // نموذج يبدأ بقائمة ناقصة يحفظ اختياراً خاطئاً
  if (!regions) return null;
  return (
    <Dialog title={branch ? `تعديل ${branch.name}` : "فرع جديد"} onClose={onClose}>
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        <TextField
          label="اسم الفرع"
          name="name"
          defaultValue={branch?.name}
          required
          error={errors.name}
        />
        <TextField
          label="الرمز"
          name="code"
          dir="ltr"
          defaultValue={branch?.code}
          placeholder="NJF"
          required
          error={errors.code}
          hint="يظهر على ملصق الشحنة"
        />
        <GovernorateField defaultValue={branch?.governorate ?? ""} error={errors.governorate} />
        <SelectField
          label="الإقليم"
          name="regionId"
          defaultValue={branch?.regionId ?? ""}
          error={errors.regionId}
        >
          <option value="">بلا إقليم</option>
          <NamedOptions items={regions.filter((r) => r.isActive || r.id === branch?.regionId)} />
        </SelectField>
        <TextField
          label="الهاتف (اختياري)"
          name="phone"
          dir="ltr"
          defaultValue={branch?.phone ?? ""}
          error={errors.phone}
        />
        <TextField
          label="رقم الإسعاف (اختياري)"
          name="emergencyPhone"
          dir="ltr"
          inputMode="numeric"
          defaultValue={branch?.emergencyPhone ?? ""}
          hint={
            branch
              ? `يؤكده مدير الفرع بمكالمة. وإذا بقي فارغاً يظهر للمندوب ${emergencyPhoneOf(branch.governorate)}`
              : "يؤكده مدير الفرع بمكالمة قبل أن يبدأ العمل"
          }
          error={errors.emergencyPhone}
        />
        <div className="sm:col-span-2">
          <TextField
            label="العنوان (اختياري)"
            name="address"
            defaultValue={branch?.address ?? ""}
            error={errors.address}
          />
        </div>
        <div className="sm:col-span-2">
          {branch ? (
            <SelectField
              label="الحالة"
              name="isActive"
              defaultValue={String(branch.isActive)}
              hint="إيقاف الفرع يخرج موظفيه من النظام فوراً حتى يعود للعمل."
            >
              <option value="true">يعمل</option>
              <option value="false">متوقف</option>
            </SelectField>
          ) : (
            <SelectField
              label="كيف يبدأ؟"
              name="isHandoverOnly"
              hint="الفرع الذي ما زال على النظام القديم يستلم هنا ما يأتيه من فرع انتقل ويسلّمه، حتى ليلة نقله."
            >
              <option value="false">فرع جديد، يعمل هنا من أول يوم</option>
              <option value="true">على النظام القديم، يستلم ويسلّم فقط</option>
            </SelectField>
          )}
        </div>
        <FormActions save={save} label={branch ? "حفظ التعديل" : "فتح الفرع"} onCancel={onClose} />
      </form>
    </Dialog>
  );
}
