"use client";

import {
  type MerchantFile,
  PARTNER_LIMITS,
  PARTNER_PAY_LABELS,
  PARTNER_PAY_WAYS,
  type Partner,
} from "@dahab/shared";
import { Dialog, FormActions, fieldErrors, SelectField, TextField } from "@/components/ui";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { useSave } from "@/lib/queries";

/** ما اتُفق عليه مع الشريك. سعره سعر متفق عليه كأي تاجر، ويسري على من يفتح حساباتهم */
export function PartnerDialog({
  merchant,
  partner,
  onClose,
}: {
  merchant: MerchantFile;
  partner: Partner | null;
  onClose: () => void;
}) {
  const save = useSave((body: object) =>
    api(`/merchants/${merchant.id}/partner`, { method: "PUT", body }),
  );
  const errors = fieldErrors(save.error);
  return (
    <Dialog
      title={partner ? "تعديل الاتفاق" : `${merchant.name} شريك استراتيجي`}
      description="يفتح نظامه حسابات تجار جدد ويرسل شحناتهم. ومن له حساب عندنا لا ينضم إلا بموافقته"
      onClose={onClose}
    >
      <form
        onSubmit={(event) => {
          const { pays, requestsPerMinute, isActive = "true" } = formObject(event);
          save.mutate(
            {
              ...{ pays, requestsPerMinute: Number(requestsPerMinute) },
              isActive: isActive === "true",
            },
            { onSuccess: onClose },
          );
        }}
        className="grid gap-4"
      >
        <SelectField
          label="لمن يخرج مال من يفتح حساباتهم؟"
          name="pays"
          defaultValue={partner?.pays ?? "merchant"}
          hint={partner && "التغيير لمن يُفتح حسابه بعد الآن، ومن سبق يبقى كما هو"}
          error={errors.pays}
        >
          {PARTNER_PAY_WAYS.map((way) => (
            <option key={way} value={way}>
              {PARTNER_PAY_LABELS[way]}
            </option>
          ))}
        </SelectField>
        <TextField
          label="حد طلبات نظامه في الدقيقة"
          name="requestsPerMinute"
          type="number"
          min={1}
          max={PARTNER_LIMITS.mostRequestsPerMinute}
          defaultValue={partner?.requestsPerMinute ?? PARTNER_LIMITS.requestsPerMinute}
          required
          error={errors.requestsPerMinute}
        />
        {partner && (
          <SelectField
            label="الحالة"
            name="isActive"
            defaultValue={String(partner.isActive)}
            hint="إذا توقف لا يعمل نظامه باسم أحد، وحسابات تجاره تبقى لهم"
          >
            <option value="true">يعمل</option>
            <option value="false">متوقف</option>
          </SelectField>
        )}
        <FormActions
          save={save}
          label={partner ? "حفظ التعديل" : "اجعله شريكاً"}
          onCancel={onClose}
        />
      </form>
    </Dialog>
  );
}
