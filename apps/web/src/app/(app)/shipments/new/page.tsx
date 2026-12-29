"use client";

import { type CustomerMessage, type Merchant, orderNumbers, type Shipment } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import clsx from "clsx";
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
  TextArea,
  TextField,
  textLink,
} from "@/components/ui";
import { MerchantPicker } from "@/features/merchants/merchant-picker";
import { type GoodsPhoto, GoodsPhotos } from "@/features/shipments/goods-photos";
import { LabelsLink } from "@/features/shipments/labels-link";
import { MessageReader } from "@/features/shipments/message-reader";
import { MoreParcelsPanels } from "@/features/shipments/more-parcels";
import { PaidLessNotice } from "@/features/shipments/paid-less-notice";
import { ParcelFields } from "@/features/shipments/parcel-fields";
import { RecipientFields } from "@/features/shipments/recipient-fields";
import { parcelOf, recipientOf, valuesOf } from "@/features/shipments/shipment-input";
import { useMoreParcels } from "@/features/shipments/use-more-parcels";
import { api } from "@/lib/api";
import { formObject, numberOrNull } from "@/lib/form";
import { areasQuery, branchesQuery, goodsAskedQuery, merchantQuery, useSave } from "@/lib/queries";

export default function NewShipmentPage() {
  const router = useRouter();
  const [merchantId, setMerchantId] = useState(
    numberOrNull(useSearchParams().get("merchantId") ?? ""),
  );
  const merchant = useQuery({
    ...merchantQuery(merchantId ?? 0),
    enabled: merchantId !== null,
  }).data;
  const branches = useQuery(branchesQuery).data ?? [];
  const areas = useQuery(areasQuery).data;
  const active = merchant?.stores.filter((store) => store.isActive) ?? [];
  // متجر في فرع آخر يضيف له ذلك الفرع
  const stores = active.filter(({ branchId }) => branches.some(({ id }) => id === branchId));
  const [storeId, setStoreId] = useState("");
  const chooseMerchant = (next: Merchant | undefined) => {
    setMerchantId(next?.id ?? null);
    setStoreId("");
    // رُفعت باسم التاجر الأول
    setGoodsPhotos([]);
  };
  const isKnown =
    merchantId !== null && merchant !== undefined && (active.length === 0 || storeId !== "");
  const asked = useQuery({
    ...goodsAskedQuery(merchantId ?? 0, numberOrNull(storeId)),
    enabled: isKnown,
  }).data;
  const [goodsPhotos, setGoodsPhotos] = useState<GoodsPhoto[]>([]);
  const more = useMoreParcels();
  // يتغير بعد كل حفظ، فإعادة الإرسال عند انقطاع الإنترنت لا تكرر الشحنة
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const [last, setLast] = useState<Shipment>();
  // كل قراءة تعيد رسم الحقول بما فُهم من الرسالة، والباقي يبقى فارغاً ومعلّماً
  const [read, setRead] = useState<{ message: CustomerMessage; at: number }>();
  const known = read && valuesOf(read.message);
  const fieldsClass = clsx(
    "grid items-start gap-4 p-5 sm:grid-cols-2",
    read && "[&_:invalid]:border-gold",
  );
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
          <LabelsLink numbers={orderNumbers(last)}>
            {last.parcel ? "اطبع ملصقات طرودها" : "اطبع ملصقها"}
          </LabelsLink>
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
              photoIds: goodsPhotos.map(({ id }) => id),
              moreParcels: more.body,
              internalNote: fields.internalNote,
            },
            {
              onSuccess: (shipment) => {
                if (!another) return router.push(`/shipments/${shipment.number}`);
                setLast(shipment);
                setRequestId(crypto.randomUUID());
                setGoodsPhotos([]);
                more.reset();
                setRead(undefined);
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
            {active.length > 0 && (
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
            {active.length > stores.length && branches.length > 0 && (
              <p className="self-center text-muted">
                له متاجر في فروع أخرى، وتلك الفروع تضيف شحناتها.
              </p>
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
          <div className="px-5 pt-5">
            <MessageReader
              areas={areas}
              onRead={(message) => setRead({ message, at: Date.now() })}
            />
          </div>
          <div className={clsx(fieldsClass, "xl:grid-cols-3")}>
            <RecipientFields
              key={read?.at}
              {...(known && { values: known.recipient })}
              errors={errors}
              customerOf={merchantId ?? undefined}
              sender={
                merchantId === null || (active.length > 0 && !storeId)
                  ? undefined
                  : { merchantId, storeId: numberOrNull(storeId) }
              }
            />
          </div>
        </Panel>
        <Panel>
          <PanelTitle>الطرد والمبلغ</PanelTitle>
          {/* أربعة حقول قصيرة في سطر، ثم الوصف والملاحظتان في سطر: لا حقل وحيد في سطره */}
          <div
            className={clsx(
              fieldsClass,
              "xl:grid-cols-12 xl:*:col-span-3 xl:[&>:nth-child(n+5)]:col-span-4",
            )}
          >
            <ParcelFields
              key={read?.at}
              {...(known && { values: known.parcel })}
              errors={errors}
              asked={asked}
              allowOpen={merchant?.allowOpen ?? false}
            />
            <TextArea
              label="ملاحظة داخلية (اختياري)"
              name="internalNote"
              hint="لموظفي المكتب وحدهم: لا تُطبع، ولا يراها التاجر ولا المندوب"
              error={errors.internalNote}
            />
            {asked && asked.photo !== "off" && merchantId !== null && (
              <GoodsPhotos
                merchantId={merchantId}
                photos={goodsPhotos}
                asked={asked}
                error={errors.photoIds}
                onChange={setGoodsPhotos}
              />
            )}
          </div>
        </Panel>
        <MoreParcelsPanels more={more} asked={asked} errors={errors} />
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
