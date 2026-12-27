"use client";

import { type CarrierShelfParcel, type CarrierWork, counted } from "@dahab/shared";
import { Ban } from "lucide-react";
import { ButtonLink, Dot, IconTile, Panel, PanelTitle, Row, Rows } from "@/components/ui";
import { formatMoment, formatNumber } from "@/lib/format";

const detail = ({ number, areaName, codAmount }: CarrierShelfParcel) =>
  [number, areaName, formatNumber(codAmount)].filter(Boolean).join("، ");

/** ما ينتظر تأكيدها، وما بقي على الرف لها، وما لا يُسلَّم ولماذا */
export function CarrierShelf({
  id,
  work: { given, ready, readyCount, barred },
}: {
  id: number;
  work: CarrierWork;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-5">
      {given.length > 0 && (
        <Panel waiting>
          <PanelTitle>تنتظر تأكيد الشركة</PanelTitle>
          <Rows>
            {given.map((batch) => (
              <Row
                key={batch.id}
                mark={<Dot tone="warn" />}
                title={`${counted(batch.parcels.filter(({ status }) => status === "given").length, "shipment")} لم تؤكدها`}
                detail={`استلمها ${batch.receiverName ?? ""}، ${formatMoment(batch.givenAt ?? batch.openedAt)}`}
                aside={<ButtonLink href={`/carriers/${id}/batches/${batch.id}`}>افتحها</ButtonLink>}
              />
            ))}
          </Rows>
        </Panel>
      )}
      <Panel>
        <PanelTitle>بقيت على الرف</PanelTitle>
        <Rows>
          {ready.map((parcel) => (
            <Row
              key={parcel.number}
              mark={<Dot tone="none" />}
              title={parcel.recipientName ?? parcel.number}
              detail={detail(parcel)}
            />
          ))}
          {ready.length === 0 && <Row title="لا شيء ينتظرها على الرف" />}
          {readyCount > ready.length && <Row title={`وكلها ${formatNumber(readyCount)}`} />}
        </Rows>
      </Panel>
      {barred.length > 0 && (
        <Panel className="bg-sand!">
          <PanelTitle>لا تُسلَّم لها</PanelTitle>
          <Rows>
            {barred.map(({ why, ...parcel }) => (
              <Row
                key={parcel.number}
                mark={<IconTile icon={Ban} tone="bad" />}
                title={parcel.recipientName ?? parcel.number}
                detail={`${parcel.number}، ${why}`}
              />
            ))}
          </Rows>
        </Panel>
      )}
    </div>
  );
}
