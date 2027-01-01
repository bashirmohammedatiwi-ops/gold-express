"use client";

import { GOVERNORATES, onlyReads, type Phones, type Shipment } from "@dahab/shared";
import type { UseMutationResult } from "@tanstack/react-query";
import { Eye, Pencil } from "lucide-react";
import { Button, FormError, Lines, Ticket, textLink } from "@/components/ui";
import { formatMoney, formatNumber } from "@/lib/format";
import { useMe } from "@/lib/queries";
import { CustomerLink } from "./customer-link";
import { InternalNote } from "./internal-note";
import { MoneyStub } from "./money-stub";

const LABEL_STATE: Partial<Record<string, string>> = { true: "مطبوع", false: "لم يُطبع بعد" };

/** وصلها: الزبون والطرد، وفي الكعب المال. الهاتف مخفي حتى يُطلب كشفه */
export function ShipmentTicket({
  shipment,
  phones,
  onEdit,
}: {
  shipment: Shipment;
  phones: UseMutationResult<Phones, Error, void>;
  onEdit: () => void;
}) {
  return (
    <Ticket stub={<MoneyStub shipment={shipment} />}>
      <div className="flex flex-wrap items-center justify-between gap-3 pb-2">
        <h2 className="text-lg">الزبون والطرد</h2>
        {shipment.editable !== "none" && (
          <Button variant="secondary" busy={phones.isPending} onClick={onEdit}>
            <Pencil aria-hidden className="size-4" />
            {shipment.editable === "all" ? "تعديل الشحنة" : "تعديل العنوان"}
          </Button>
        )}
      </div>
      <Lines
        items={(
          [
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
            ["مناولة الطرد", shipment.handling],
            ["الملصق", LABEL_STATE[String(shipment.isLabelPrinted)] ?? null],
            ["فتح الطرد قبل الدفع", shipment.allowOpen ? "يُسمح" : "لا يُسمح"],
            ["ملاحظة للمندوب", shipment.notes],
            ["ملاحظة داخلية", <InternalNote key="note" shipment={shipment} />],
            ["صفحة الزبون", <CustomerLink key="link" shipment={shipment} />],
          ] as const
        ).filter(([, value]) => value !== null)}
      />
      <FormError error={phones.error} />
    </Ticket>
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
  const reads = onlyReads(useMe());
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
      {!reads && (
        <Button variant="quiet" busy={busy} onClick={onReveal} title="يُسجل باسمك">
          <Eye aria-hidden className="size-4" />
          كشف الرقم
        </Button>
      )}
    </span>
  );
}
