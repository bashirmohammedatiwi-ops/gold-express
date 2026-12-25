"use client";

import type { Merchant } from "@dahab/shared";
import { useState } from "react";
import { BranchField } from "@/components/choices";
import { Dialog, FormActions, fieldErrors, SelectField, TextField } from "@/components/ui";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { useMe, useSave } from "@/lib/queries";

export function MerchantDialog({
  merchant,
  onClose,
}: {
  merchant: Merchant | null;
  onClose: () => void;
}) {
  const me = useMe();
  const [isActive, setActive] = useState(merchant?.isActive ?? true);
  const save = useSave((body: object) =>
    api(merchant ? `/merchants/${merchant.id}` : "/merchants", {
      method: merchant ? "PATCH" : "POST",
      body,
    }),
  );
  const errors = fieldErrors(save.error);
  return (
    <Dialog title={merchant ? `تعديل ${merchant.name}` : "تاجر جديد"} onClose={onClose}>
      <form
        onSubmit={(event) => {
          const { branchId, allowOpen, stopReason, ...fields } = formObject(event);
          save.mutate(
            {
              ...fields,
              allowOpen: allowOpen === "true",
              // الفرع لا يظهر لمن لا يملك تغييره
              ...(branchId ? { branchId: Number(branchId) } : {}),
              ...(merchant ? { isActive, stopReason: stopReason ?? "" } : {}),
            },
            { onSuccess: onClose },
          );
        }}
        className="grid gap-4 sm:grid-cols-2"
      >
        <TextField
          label="اسم التاجر أو المتجر"
          name="name"
          defaultValue={merchant?.name}
          required
          error={errors.name}
        />
        <TextField
          label="رقم الموبايل"
          name="phone"
          type="tel"
          dir="ltr"
          defaultValue={merchant?.phone}
          placeholder="0770 123 4567"
          required
          error={errors.phone}
        />
        {(!merchant || me.scope === "company") && (
          <BranchField
            label="الفرع المسؤول"
            defaultValue={merchant?.branchId}
            hint="يستلم منه ويدفع له"
            error={errors.branchId}
          />
        )}
        <TextField
          label="نوع البضاعة (اختياري)"
          name="goodsType"
          defaultValue={merchant?.goodsType ?? ""}
          placeholder="ملابس، إلكترونيات"
          error={errors.goodsType}
        />
        <TextField
          label="العنوان (اختياري)"
          name="address"
          defaultValue={merchant?.address ?? ""}
          error={errors.address}
        />
        <div className="sm:col-span-2">
          <SelectField
            label="هل يفتح الزبون الطرد قبل الدفع؟"
            name="allowOpen"
            defaultValue={String(merchant?.allowOpen ?? false)}
            hint="جواب التاجر المسبق. يُملأ به كل طلب جديد ويمكن تغييره للشحنة."
          >
            <option value="false">لا يُسمح</option>
            <option value="true">يُسمح</option>
          </SelectField>
        </div>
        {merchant && (
          <SelectField
            label="الحالة"
            value={String(isActive)}
            onChange={(event) => setActive(event.target.value === "true")}
          >
            <option value="true">فعال</option>
            <option value="false">متوقف</option>
          </SelectField>
        )}
        {!isActive && (
          <TextField
            label="سبب الإيقاف"
            name="stopReason"
            defaultValue={merchant?.stopReason ?? ""}
            required
            hint="لا تُقبل منه شحنات جديدة، والحالية تكمل طريقها"
            error={errors.stopReason}
          />
        )}
        <FormActions
          save={save}
          label={merchant ? "حفظ التعديل" : "إضافة التاجر"}
          onCancel={onClose}
        />
      </form>
    </Dialog>
  );
}
