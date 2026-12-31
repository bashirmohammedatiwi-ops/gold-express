"use client";

import { GOVERNORATES, onlyReads, orderNumbers, type Phones } from "@dahab/shared";
import { useMutation, useQuery } from "@tanstack/react-query";
import dynamic from "next/dynamic";
import { useParams } from "next/navigation";
import { useState } from "react";
import { Page } from "@/components/page";
import { ListState, Notice, Opening, Panel } from "@/components/ui";
import { ShipmentAmountsPanel } from "@/features/amounts/shipment-amounts";
import { ShipmentCases } from "@/features/cases/shipment-cases";
import { ShipmentChangesPanel } from "@/features/changes/shipment-changes";
import { DeliveryProofPanel } from "@/features/delivery-proof/delivery-proof-panel";
import { ShipmentPickupChecks } from "@/features/handovers/shipment-pickup-checks";
import { AddParcel } from "@/features/shipments/add-parcel";
import { JourneyFull } from "@/features/shipments/journey";
import { LabelsLink } from "@/features/shipments/labels-link";
import { OrderParcels } from "@/features/shipments/order-parcels";
import { PaidLessNotice } from "@/features/shipments/paid-less-notice";
import { ShipmentAnswers } from "@/features/shipments/shipment-answers";
import { ShipmentEvents } from "@/features/shipments/shipment-events";
import { ShipmentTicket } from "@/features/shipments/shipment-ticket";
import { SplitNotice } from "@/features/shipments/split-notice";
import { api } from "@/lib/api";
import { shipmentQuery, useMe } from "@/lib/queries";

const EditDialog = dynamic(
  () => import("@/features/shipments/edit-dialog").then((module) => module.EditDialog),
  { loading: Opening },
);

export default function ShipmentPage() {
  const me = useMe();
  const { number } = useParams<{ number: string }>();
  const query = useQuery(shipmentQuery(number));
  const [editing, setEditing] = useState(false);
  // كشف الرقم يُسجل، لذلك يحدث بطلب صريح ولا يُحفظ بعد مغادرة الصفحة
  const reveal = useMutation({
    mutationFn: () => api<Phones>(`/shipments/${number}/phones`, { method: "POST" }),
  });
  const { data: shipment } = query;
  const back = { href: "/shipments", label: "رجوع إلى الشحنات" };
  if (!shipment) {
    return (
      <Page title={<bdi dir="ltr">{number}</bdi>} back={back}>
        <Panel>
          <ListState query={query} empty={false} emptyText="" />
        </Panel>
      </Page>
    );
  }
  const edit = () =>
    reveal.data
      ? setEditing(true)
      : reveal.mutate(undefined, { onSuccess: () => setEditing(true) });

  return (
    <Page
      title={shipment.recipientName ?? "زبون بلا اسم"}
      back={back}
      description={
        <>
          <bdi dir="ltr" className="tabular-nums">
            {shipment.number}
          </bdi>
          ، من {shipment.storeName ?? shipment.merchantName} إلى{" "}
          {GOVERNORATES[shipment.governorate]}، {shipment.areaName ?? "بلا منطقة"}
        </>
      }
      download={{ name: "shipment", filters: { number } }}
      actions={
        !onlyReads(me) && (
          <>
            <AddParcel shipment={shipment} />
            <LabelsLink numbers={[shipment.number]} variant="secondary">
              طباعة الملصق
            </LabelsLink>
          </>
        )
      }
      header={<JourneyFull shipment={shipment} events={shipment.events} />}
    >
      {shipment.areaId === null && (
        <Notice tone="warn">
          بلا منطقة: لا تُنقل ولا تُحسب أجرتها قبل تحديدها. عدّل العنوان واختر المنطقة.
        </Notice>
      )}
      <PaidLessNotice shipment={shipment} />
      <OrderParcels
        shipment={shipment}
        href={(other) => `/shipments/${other}`}
        print={
          <LabelsLink numbers={orderNumbers(shipment)} variant="secondary">
            ملصقاتها كلها
          </LabelsLink>
        }
      />
      <SplitNotice shipment={shipment} />
      <ShipmentAnswers shipment={shipment} />
      {/* على الهاتف: وصلها أولاً، ثم ما حدث */}
      <div className="grid items-start gap-4.5 xl:grid-cols-[1.6fr_1fr]">
        <div className="flex min-w-0 flex-col gap-4.5 xl:col-start-2 xl:row-start-1">
          <ShipmentTicket shipment={shipment} phones={reveal} onEdit={edit} />
          <DeliveryProofPanel number={shipment.number} />
        </div>
        <div className="flex min-w-0 flex-col gap-4.5">
          <ShipmentAmountsPanel number={shipment.number} />
          <ShipmentChangesPanel number={shipment.number} />
          <ShipmentCases number={shipment.number} />
          <ShipmentPickupChecks number={shipment.number} />
          <ShipmentEvents events={shipment.events} />
        </div>
      </div>
      {editing && (
        <EditDialog
          shipment={shipment}
          phones={reveal.data}
          onClose={() => {
            setEditing(false);
            reveal.reset();
          }}
        />
      )}
    </Page>
  );
}
