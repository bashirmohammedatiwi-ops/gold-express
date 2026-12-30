"use client";

import { can } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { GovernorateField, NamedOptions } from "@/components/choices";
import { SelectField, TextField } from "@/components/ui";
import { CustomerCard } from "@/features/customers/customer-card";
import { numberOrNull } from "@/lib/form";
import { areasQuery, useMe } from "@/lib/queries";
import { FeeHint, type Sender } from "./fee-hint";
import type { RecipientValues } from "./shipment-input";
import { type RecipientFieldName, useRecipient } from "./use-recipient";

/** الزبون والعنوان */
export function RecipientFields({
  values = {},
  errors,
  sender,
  customerOf,
  pendingMerchantId,
  onAreaChange,
}: {
  /** ما يُعرف قبل الكتابة: شحنة تُعدّل، أو رسالة قُرئت */
  values?: RecipientValues;
  errors: Record<string, string>;
  /** لعرض الأجرة قبل الحفظ */
  sender: Sender | undefined;
  /** تاجر الشحنة الجديدة، فتظهر بطاقة زبونه عندما يكتمل الرقم */
  customerOf?: number | undefined;
  /** لحفظ صلة الحقول بالتاجر أثناء التحقق فقط، ولا تُفتح به بطاقة الزبون. */
  pendingMerchantId?: number | undefined;
  onAreaChange?: (areaId: number | null) => void;
}) {
  const allowed = can(useMe(), "branches.read");
  const directory = useQuery({ ...areasQuery, enabled: allowed });
  const areas = allowed ? (directory.data ?? []) : [];
  const { texts, write, fill } = useRecipient(values, customerOf ?? pendingMerchantId);
  const { governorate, areaId } = texts;
  const choices = areas.filter(
    (area) => area.governorate === governorate && (area.isActive || String(area.id) === areaId),
  );
  const field = (name: RecipientFieldName) => ({
    name,
    value: texts[name],
    onChange: (event: { target: { value: string } }) => write({ [name]: event.target.value }),
    error: errors[name],
  });
  return (
    <>
      <TextField
        label="هاتف الزبون"
        {...field("recipientPhone")}
        type="tel"
        dir="ltr"
        placeholder="0770 123 4567"
        required
      />
      <CustomerCard
        merchantId={customerOf}
        phone={texts.recipientPhone}
        areas={areas}
        onUse={fill}
      />
      <TextField label="هاتف ثانٍ (اختياري)" {...field("recipientPhone2")} type="tel" dir="ltr" />
      <TextField label="اسم الزبون (اختياري)" {...field("recipientName")} />
      <GovernorateField
        value={governorate}
        onChange={(event) => {
          write({ governorate: event.target.value, areaId: "" });
          onAreaChange?.(null);
        }}
        error={errors.governorate}
      />
      {!allowed ? (
        <div className="self-center text-sm text-muted">
          {areaId && <input type="hidden" name="areaId" value={areaId} />}
          {areaId ? "المنطقة محفوظة." : "يمكنك متابعة الإدخال بالمحافظة والعنوان."} لا تملك صلاحية
          قراءة دليل المناطق.
        </div>
      ) : (
        <SelectField
          label="المنطقة"
          {...field("areaId")}
          onChange={(event) => {
            write({ areaId: event.target.value });
            onAreaChange?.(numberOrNull(event.target.value));
          }}
          disabled={!governorate}
          hint={
            areaId ? (
              <FeeHint sender={sender} areaId={Number(areaId)} />
            ) : (
              "إذا لم تعرفها اتركها، وتُحدد لاحقاً قبل التوزيع"
            )
          }
        >
          <option value="">غير معروفة الآن</option>
          <NamedOptions items={choices} />
        </SelectField>
      )}
      <TextField label="العنوان وأقرب نقطة دالة" {...field("address")} required />
    </>
  );
}
