"use client";

import type { Merchant } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { NamedOptions } from "@/components/choices";
import { Dialog, FormActions, fieldErrors, SelectField, TextArea } from "@/components/ui";
import { api } from "@/lib/api";
import { formObject, numberOrNull } from "@/lib/form";
import { priceListsQuery, useSave } from "@/lib/queries";

/** يطلب نقل التاجر إلى قائمة أخرى. لا يتغير سعره حتى يوافق شخص ثانٍ */
export function PriceListDialog({
  merchant,
  onClose,
}: {
  merchant: Merchant;
  onClose: () => void;
}) {
  const lists = useQuery(priceListsQuery).data;
  const save = useSave((body: object) =>
    api(`/merchants/${merchant.id}/price-list`, { method: "POST", body }),
  );
  const errors = fieldErrors(save.error);
  // نموذج يبدأ بقوائم ناقصة يحفظ اختياراً خاطئاً
  if (!lists) return null;
  return (
    <Dialog
      title="تغيير قائمة الأسعار"
      description={`${merchant.name}. يسري بعد أن يوافق عليه شخص غيرك`}
      onClose={onClose}
    >
      <form
        onSubmit={(event) => {
          const { priceListId, reason } = formObject(event);
          save.mutate({ priceListId: numberOrNull(priceListId), reason }, { onSuccess: onClose });
        }}
        className="grid gap-4"
      >
        <SelectField
          label="القائمة الجديدة"
          name="priceListId"
          defaultValue={merchant.priceListId ?? ""}
          hint="قائمة أغلى لا تُربط، بل يُعدّ له سعر متفق عليه"
          error={errors.priceListId}
        >
          <option value="">السعر العام</option>
          <NamedOptions items={lists} />
        </SelectField>
        <TextArea label="السبب" name="reason" required error={errors.reason} />
        <FormActions save={save} label="إرسال للموافقة" onCancel={onClose} />
      </form>
    </Dialog>
  );
}
