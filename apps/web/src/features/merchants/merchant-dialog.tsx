"use client";

import type { Merchant } from "@dahab/shared";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { BranchField } from "@/components/choices";
import { Dialog, FormActions, fieldErrors, SelectField, TextField } from "@/components/ui";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { useMe, useSave } from "@/lib/queries";

const stateOf = ({ isActive, trustReason }: Merchant) => {
  if (!isActive) return "stopped";
  return trustReason === null ? "active" : "trusted";
};

export function MerchantDialog({
  merchant,
  onClose,
}: {
  merchant: Merchant | null;
  onClose: () => void;
}) {
  const me = useMe();
  const [state, setState] = useState(merchant ? stateOf(merchant) : "active");
  const [isExempt, setExempt] = useState(merchant ? merchant.noFollowUpReason !== null : false);
  const router = useRouter();
  const save = useSave((body: object) =>
    api<{ id: number } | undefined>(merchant ? `/merchants/${merchant.id}` : "/merchants", {
      method: merchant ? "PATCH" : "POST",
      body,
    }),
  );
  const errors = fieldErrors(save.error);
  return (
    <Dialog title={merchant ? `تعديل ${merchant.name}` : "تاجر جديد"} onClose={onClose}>
      <form
        onSubmit={(event) => {
          const { branchId, allowOpen, stopReason, trustReason, noFollowUpReason, ...fields } =
            formObject(event);
          save.mutate(
            {
              ...fields,
              allowOpen: allowOpen === "true",
              // الفرع لا يظهر لمن لا يملك تغييره
              ...(branchId ? { branchId: Number(branchId) } : {}),
              ...(merchant && {
                isActive: state !== "stopped",
                stopReason: stopReason ?? "",
                trustReason: trustReason ?? "",
                noFollowUpReason: noFollowUpReason ?? "",
              }),
            },
            {
              onSuccess: (created) => {
                onClose();
                // في صفحته خطوته التالية: كيف يدخل، ومتاجره، وأول شحنة منه
                if (!merchant && created) router.push(`/merchants/${created.id}`);
              },
            },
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
            value={state}
            onChange={(event) => setState(event.target.value)}
          >
            <option value="active">فعال</option>
            <option value="trusted">موثوق</option>
            <option value="stopped">متوقف</option>
          </SelectField>
        )}
        {state === "trusted" && (
          <TextField
            label="لماذا نثق به؟"
            name="trustReason"
            defaultValue={merchant?.trustReason ?? ""}
            required
            hint="يظهر مع اسمه في قائمة التجار"
            error={errors.trustReason}
          />
        )}
        {state === "stopped" && (
          <TextField
            label="سبب الإيقاف"
            name="stopReason"
            defaultValue={merchant?.stopReason ?? ""}
            required
            hint="لا تُقبل منه شحنات جديدة، والحالية تكمل طريقها"
            error={errors.stopReason}
          />
        )}
        {merchant && (
          <SelectField
            label="شحناته المتعثرة"
            value={String(isExempt)}
            onChange={(event) => setExempt(event.target.value === "true")}
          >
            <option value="false">يتصل موظف المتابعة</option>
            <option value="true">لا يتصل بها أحد</option>
          </SelectField>
        )}
        {isExempt && (
          <TextField
            label="سبب الإعفاء من المتابعة"
            name="noFollowUpReason"
            defaultValue={merchant?.noFollowUpReason ?? ""}
            required
            hint="تُعاد زيارتها، وبعد آخر زيارة يتأكد راجعها وحده. والغالية تبقى تُتابع"
            error={errors.noFollowUpReason}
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
