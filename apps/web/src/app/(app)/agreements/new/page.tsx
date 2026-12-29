"use client";

import type { AgreementInput, Merchant } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { NamedOptions } from "@/components/choices";
import { Page } from "@/components/page";
import {
  Button,
  DateField,
  FormError,
  fieldErrors,
  Notice,
  Panel,
  PanelTitle,
  SelectField,
  TextArea,
  TextField,
} from "@/components/ui";
import { newRate, type RateDraft, RateRows, rateOf } from "@/features/agreements/rate-rows";
import { MerchantPicker } from "@/features/merchants/merchant-picker";
import { api } from "@/lib/api";
import { formObject, numberOrNull, startOfDay } from "@/lib/form";
import { isoDate } from "@/lib/format";
import { merchantQuery, useSave } from "@/lib/queries";

export default function NewAgreementPage() {
  const router = useRouter();
  const fromLink = numberOrNull(useSearchParams().get("merchantId") ?? "");
  const [merchantId, setMerchantId] = useState(fromLink);
  const merchant = useQuery({
    ...merchantQuery(merchantId ?? 0),
    enabled: merchantId !== null,
  }).data;
  const [rates, setRates] = useState<RateDraft[]>([newRate()]);
  const save = useSave((body: AgreementInput) =>
    api<{ id: number }>("/agreements", { method: "POST", body }),
  );
  const errors = fieldErrors(save.error);
  const [isMissing, setMissing] = useState(false);
  const choose = (next: Merchant | undefined) => {
    setMerchantId(next?.id ?? null);
    setMissing(false);
  };

  return (
    <Page
      title="سعر متفق عليه جديد"
      back={{ href: "/agreements", label: "رجوع إلى الأسعار المتفق عليها" }}
      description="يسري بعد موافقة شخص آخر. وإذا رفع سعراً على التاجر ينتظر قبوله أيضاً"
      search={false}
    >
      <form
        onSubmit={(event) => {
          const form = formObject(event);
          if (merchantId === null) return setMissing(true);
          save.mutate(
            {
              merchantId,
              storeId: numberOrNull(form.storeId),
              startsAt: startOfDay(form.startsOn),
              endsAt: startOfDay(form.endsOn),
              returnFee: numberOrNull(form.returnFee),
              reason: form.reason ?? "",
              rates: rates.map(rateOf),
            },
            { onSuccess: ({ id }) => router.push(`/agreements/${id}`) },
          );
        }}
        className="flex flex-col gap-6"
      >
        <Panel>
          <PanelTitle>مع من؟</PanelTitle>
          <div className="grid items-start gap-4 p-5 lg:grid-cols-2">
            <MerchantPicker
              value={merchantId === null ? undefined : merchant}
              onChange={choose}
              error={isMissing ? "اختر التاجر أولاً" : errors.merchantId}
            />
            {merchant && merchant.stores.length > 0 && (
              <SelectField label="يشمل" name="storeId" error={errors.storeId}>
                <option value="">كل متاجره</option>
                <NamedOptions items={merchant.stores.filter((store) => store.isActive)} />
              </SelectField>
            )}
          </div>
        </Panel>
        <Panel>
          <PanelTitle>الأسعار</PanelTitle>
          <RateRows rates={rates} onChange={setRates} />
          {errors.rates && (
            <div className="px-5 pb-5">
              <Notice tone="bad">{errors.rates}</Notice>
            </div>
          )}
        </Panel>
        <Panel>
          <PanelTitle>المدة والشروط</PanelTitle>
          <div className="grid items-start gap-4 p-5 sm:grid-cols-3">
            <DateField
              label="يبدأ في"
              name="startsOn"
              min={isoDate(1)}
              hint="فارغ: يبدأ مع الموافقة"
              error={errors.startsAt}
            />
            <DateField
              label="ينتهي في"
              name="endsOn"
              min={isoDate(1)}
              hint="فارغ: بلا نهاية"
              error={errors.endsAt}
            />
            <TextField
              label="أجرة الراجع (د.ع)"
              name="returnFee"
              type="number"
              min={0}
              step={250}
              dir="ltr"
              hint="فارغ: القاعدة العامة"
              error={errors.returnFee}
            />
            <div className="sm:col-span-3">
              <TextArea
                label="على أي أساس تفاوضتم؟"
                name="reason"
                required
                placeholder="حجم شهري متوقع، منافس، تجربة لثلاثة أشهر"
                error={errors.reason}
              />
            </div>
          </div>
        </Panel>
        <FormError error={save.error} />
        <Button
          type="submit"
          variant="gold"
          size="main"
          busy={save.isPending}
          className="sm:self-start"
        >
          أرسله للموافقة
        </Button>
      </form>
    </Page>
  );
}
