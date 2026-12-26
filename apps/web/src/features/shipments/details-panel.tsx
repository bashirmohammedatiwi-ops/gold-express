"use client";

import { GOVERNORATES, type Phones, type Shipment } from "@dahab/shared";
import type { UseMutationResult } from "@tanstack/react-query";
import { Eye, Pencil } from "lucide-react";
import { Facts } from "@/components/facts";
import { Button, FormError, Panel, PanelTitle, textLink } from "@/components/ui";
import { formatMoney, formatNumber } from "@/lib/format";
import { CustomerLink } from "./customer-link";

/** الزبون والطرد. الهاتف مخفي حتى يُطلب كشفه */
export function DetailsPanel({
  shipment,
  phones,
  onEdit,
}: {
  shipment: Shipment;
  phones: UseMutationResult<Phones, Error, void>;
  onEdit: () => void;
}) {
  return (
    <Panel>
      <PanelTitle
        aside={
          shipment.editable !== "none" && (
            <Button variant="secondary" busy={phones.isPending} onClick={onEdit}>
              <Pencil aria-hidden className="size-4" />
              {shipment.editable === "all" ? "تعديل الشحنة" : "تعديل العنوان"}
            </Button>
          )
        }
      >
        الزبون والطرد
      </PanelTitle>
      <Facts
        items={[
          ["الزبون", shipment.recipientName],
          [
            "الهاتف",
            <Phone
              key="phone"
              masked={shipment.recipientPhone}
              phones={phones.data}
              onReveal={() => phones.mutate()}
              busy={phones.isPending}
            />,
          ],
          [
            "العنوان",
            <>
              {GOVERNORATES[shipment.governorate]}، {shipment.areaName ?? "بلا منطقة"}،{" "}
              {shipment.address}
            </>,
          ],
          ["وصل التاجر", shipment.reference && <bdi>{shipment.reference}</bdi>],
          ["رقمها القديم", shipment.oldNumber && <bdi>{shipment.oldNumber}</bdi>],
          [
            "البضاعة",
            `${shipment.description ?? "بلا وصف"}، القطع: ${formatNumber(shipment.pieces)}`,
          ],
          [
            "قيمتها المعلنة",
            shipment.declaredValue === null ? null : formatMoney(shipment.declaredValue),
          ],
          ["فتح الطرد قبل الدفع", shipment.allowOpen ? "يُسمح" : "لا يُسمح"],
          ["ملاحظة للمندوب", shipment.notes],
          ["صفحة الزبون", <CustomerLink key="link" shipment={shipment} />],
        ]}
      />
      <div className="px-5 pb-5 empty:hidden">
        <FormError error={phones.error} />
      </div>
    </Panel>
  );
}

function Phone({
  masked,
  phones,
  busy,
  onReveal,
}: {
  masked: string;
  phones: Phones | undefined;
  busy: boolean;
  onReveal: () => void;
}) {
  if (phones) {
    return [phones.phone, phones.phone2].map(
      (phone) =>
        phone && (
          <a key={phone} href={`tel:${phone}`} dir="ltr" className={`${textLink} me-4`}>
            {phone}
          </a>
        ),
    );
  }
  return (
    <span className="flex flex-wrap items-center gap-1">
      <bdi dir="ltr" className="tabular-nums">
        {masked}
      </bdi>
      <Button variant="quiet" busy={busy} onClick={onReveal} title="يُسجل باسمك">
        <Eye aria-hidden className="size-4" />
        كشف الرقم
      </Button>
    </span>
  );
}
