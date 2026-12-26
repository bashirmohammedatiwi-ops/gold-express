"use client";

import { GOVERNORATES, type Phones } from "@dahab/shared";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useParams } from "next/navigation";
import { useState } from "react";
import { Page } from "@/components/page";
import { ListState, Notice, Panel } from "@/components/ui";
import { ShipmentAmountsPanel } from "@/features/amounts/shipment-amounts";
import { ShipmentCases } from "@/features/cases/shipment-cases";
import { ShipmentChangesPanel } from "@/features/changes/shipment-changes";
import { DeliveryProofPanel } from "@/features/delivery-proof/delivery-proof-panel";
import { ShipmentPickupChecks } from "@/features/handovers/shipment-pickup-checks";
import { DetailsPanel } from "@/features/shipments/details-panel";
import { EditDialog } from "@/features/shipments/edit-dialog";
import { Headlines } from "@/features/shipments/headlines";
import { JourneyFull } from "@/features/shipments/journey";
import { LabelsLink } from "@/features/shipments/labels-link";
import { MoneyPanel } from "@/features/shipments/money-panel";
import { OperationsPanel } from "@/features/shipments/operations-panel";
import { PaidLessNotice } from "@/features/shipments/paid-less-notice";
import { ShipmentEvents } from "@/features/shipments/shipment-events";
import { SplitNotice } from "@/features/shipments/split-notice";
import { api } from "@/lib/api";
import { shipmentQuery } from "@/lib/queries";

export default function ShipmentPage() {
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
      title={
        <bdi dir="ltr" className="tabular-nums">
          {shipment.number}
        </bdi>
      }
      back={back}
      description={`من ${shipment.merchantName} في ${shipment.originBranchName} إلى زبون في ${GOVERNORATES[shipment.governorate]}`}
      download={{ name: "shipment", filters: { number } }}
      actions={
        <LabelsLink numbers={[shipment.number]} variant="gold">
          طباعة الملصق
        </LabelsLink>
      }
      header={<JourneyFull shipment={shipment} events={shipment.events} />}
    >
      {shipment.areaId === null && (
        <Notice tone="warn">
          بلا منطقة: لا تُنقل ولا تُحسب أجرتها قبل تحديدها. عدّل العنوان واختر المنطقة.
        </Notice>
      )}
      <PaidLessNotice shipment={shipment} />
      <SplitNotice shipment={shipment} />
      <Headlines shipment={shipment} />
      <div className="grid items-start gap-6 xl:grid-cols-[1.6fr_1fr]">
        <div className="flex min-w-0 flex-col gap-6">
          <DetailsPanel shipment={shipment} phones={reveal} onEdit={edit} />
          <ShipmentEvents events={shipment.events} />
        </div>
        <div className="flex min-w-0 flex-col gap-6">
          <DeliveryProofPanel number={shipment.number} />
          <ShipmentAmountsPanel number={shipment.number} />
          <ShipmentChangesPanel number={shipment.number} />
          <OperationsPanel shipment={shipment} />
          <MoneyPanel shipment={shipment} />
          <ShipmentPickupChecks number={shipment.number} />
          <ShipmentCases number={shipment.number} />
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
