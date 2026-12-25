"use client";

import type { Merchant, Store } from "@dahab/shared";
import { BranchField } from "@/components/choices";
import { Dialog, FormActions, fieldErrors, SelectField, TextField } from "@/components/ui";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { useSave } from "@/lib/queries";

export function StoreDialog({
  merchant,
  store,
  onClose,
}: {
  merchant: Merchant;
  store: Store | null;
  onClose: () => void;
}) {
  const save = useSave((body: object) =>
    api(store ? `/stores/${store.id}` : `/merchants/${merchant.id}/stores`, {
      method: store ? "PATCH" : "POST",
      body,
    }),
  );
  const errors = fieldErrors(save.error);
  return (
    <Dialog
      title={store ? `تعديل ${store.name}` : "متجر جديد"}
      description={`من متاجر ${merchant.name}. محاسبته تبقى في ${merchant.branchName}`}
      onClose={onClose}
    >
      <form
        onSubmit={(event) => {
          const { branchId, isActive, ...fields } = formObject(event);
          save.mutate(
            {
              ...fields,
              branchId: Number(branchId),
              ...(store ? { isActive: isActive === "true" } : {}),
            },
            { onSuccess: onClose },
          );
        }}
        className="grid gap-4 sm:grid-cols-2"
      >
        <TextField
          label="اسم المتجر"
          name="name"
          defaultValue={store?.name}
          required
          error={errors.name}
        />
        <BranchField
          label="فرع الاستلام"
          defaultValue={store?.branchId ?? merchant.branchId}
          hint="تُستلم منه شحناته، وعليه تُحسب أسعارها"
          error={errors.branchId}
        />
        <TextField
          label="العنوان (اختياري)"
          name="address"
          defaultValue={store?.address ?? ""}
          error={errors.address}
        />
        {store && (
          <SelectField
            label="الحالة"
            name="isActive"
            defaultValue={String(store.isActive)}
            hint="المتوقف لا يُختار لشحنة جديدة"
          >
            <option value="true">فعال</option>
            <option value="false">متوقف</option>
          </SelectField>
        )}
        <FormActions
          save={save}
          label={store ? "حفظ التعديل" : "إضافة المتجر"}
          onCancel={onClose}
        />
      </form>
    </Dialog>
  );
}
