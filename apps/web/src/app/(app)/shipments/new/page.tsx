"use client";

import type { Merchant, Shipment } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { ChooseOption, NamedOptions } from "@/components/choices";
import { Page } from "@/components/page";
import {
  Button,
  FormError,
  fieldErrors,
  Notice,
  Panel,
  PanelTitle,
  SelectField,
  TextField,
  textLink,
} from "@/components/ui";
import { MerchantPicker } from "@/features/merchants/merchant-picker";
import { LabelsLink } from "@/features/shipments/labels-link";
import { PaidLessNotice } from "@/features/shipments/paid-less-notice";
import { ParcelFields } from "@/features/shipments/parcel-fields";
import { RecipientFields } from "@/features/shipments/recipient-fields";
import { parcelOf, recipientOf } from "@/features/shipments/shipment-input";
import { api } from "@/lib/api";
import { formObject, numberOrNull } from "@/lib/form";
import { merchantQuery, useSave } from "@/lib/queries";

export default function NewShipmentPage() {
  const router = useRouter();
  const [merchantId, setMerchantId] = useState(
    numberOrNull(useSearchParams().get("merchantId") ?? ""),
  );
  const merchant = useQuery({
    ...merchantQuery(merchantId ?? 0),
    enabled: merchantId !== null,
  }).data;
  const stores = merchant?.stores.filter((store) => store.isActive) ?? [];
  const [storeId, setStoreId] = useState("");
  const chooseMerchant = (next: Merchant | undefined) => {
    setMerchantId(next?.id ?? null);
    setStoreId("");
  };
  // يتغير بعد كل حفظ، فإعادة الإرسال عند انقطاع الإنترنت لا تكرر الشحنة
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const [last, setLast] = useState<Shipment>();
  const save = useSave((body: object) => api<Shipment>("/shipments", { method: "POST", body }));
  const errors = fieldErrors(save.error);

  return (
    <Page
      title="شحنة جديدة"
      back={{ href: "/shipments", label: "رجوع إلى الشحنات" }}
      description="الرقم والملصق يُصدران بعد الحفظ"
      search={false}
    >
      {last && (
        <div className="flex flex-wrap items-center gap-3">
          <Notice tone="good">
            حُفظت الشحنة{" "}
            <Link href={`/shipments/${last.number}`} className={textLink}>
              <bdi dir="ltr">{last.number}</bdi>
            </Link>
            .
          </Notice>
          <LabelsLink numbers={[last.number]}>اطبع ملصقها</LabelsLink>
        </div>
      )}
      {last && <PaidLessNotice shipment={last} />}
      <form
        key={requestId}
        onSubmit={(event) => {
          const fields = formObject(event);
          const another = (event.nativeEvent as SubmitEvent).submitter?.id === "another";
          save.mutate(
            {
              requestId,
              merchantId,
              storeId: numberOrNull(storeId),
              reference: fields.reference,
              ...recipientOf(fields),
              ...parcelOf(fields),
            },
            {
              onSuccess: (shipment) => {
                if (!another) return router.push(`/shipments/${shipment.number}`);
                setLast(shipment);
                setRequestId(crypto.randomUUID());
                window.scrollTo({ top: 0 });
              },
            },
          );
        }}
        className="flex flex-col gap-6"
      >
        <Panel>
          <PanelTitle>من التاجر</PanelTitle>
          <div className="grid items-start gap-4 p-5 lg:grid-cols-2">
            <MerchantPicker
              value={merchantId === null ? undefined : merchant}
              onChange={chooseMerchant}
              error={errors.merchantId && "اختر التاجر"}
            />
            {stores.length > 0 && (
              <SelectField
                label="المتجر"
                value={storeId}
                onChange={(event) => setStoreId(event.target.value)}
                required
                error={errors.storeId}
              >
                <ChooseOption />
                <NamedOptions items={stores} />
              </SelectField>
            )}
            <TextField
              label="رقم الوصل عند التاجر (اختياري)"
              name="reference"
              dir="ltr"
              error={errors.reference}
            />
          </div>
        </Panel>
        <Panel>
          <PanelTitle>إلى الزبون</PanelTitle>
          <div className="grid items-start gap-4 p-5 sm:grid-cols-2 xl:grid-cols-3">
            <RecipientFields
              errors={errors}
              sender={
                merchantId === null || (stores.length > 0 && !storeId)
                  ? undefined
                  : { merchantId, storeId: numberOrNull(storeId) }
              }
            />
          </div>
        </Panel>
        <Panel>
          <PanelTitle>الطرد والمبلغ</PanelTitle>
          <div className="grid items-start gap-4 p-5 sm:grid-cols-2 xl:grid-cols-3">
            <ParcelFields errors={errors} allowOpen={merchant?.allowOpen ?? false} />
          </div>
        </Panel>
        <FormError error={save.error} />
        <div className="flex flex-wrap justify-end gap-2.5">
          <Button type="submit" id="another" variant="secondary" busy={save.isPending}>
            حفظ وإضافة أخرى
          </Button>
          <Button type="submit" busy={save.isPending}>
            حفظ وفتح الشحنة
          </Button>
        </div>
      </form>
    </Page>
  );
}
