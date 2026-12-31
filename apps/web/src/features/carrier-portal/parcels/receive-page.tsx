"use client";

import { counted, GOVERNORATES, type PortalParcel, type PortalReceived } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { CountedHeadline } from "@/components/counted-headline";
import { api } from "@/lib/api";
import { formatMoment, formatMoney } from "@/lib/format";
import { NotFromHere } from "../home-page";
import { portalHomeQuery, portalParcelsQuery, useCarrierUser } from "../queries";
import { CarrierPage } from "../shell/page";
import { inHundreds, TickList, TickResult } from "./tick-list";

/** عدّ ثم تأكيد. ما لم يُعلَّم يبقى بعهدتنا */
export function ReceivePage() {
  const { mayTell } = useCarrierUser();
  const waiting = useQuery(portalHomeQuery).data?.counts.waiting;
  const [result, setResult] = useState<PortalReceived>();
  return (
    <CarrierPage
      title="تأكيد الاستلام"
      download={{ name: "portal-parcels", filters: { view: "waiting" } }}
      header={
        !!waiting && (
          <div className="pb-4.5">
            <CountedHeadline count={waiting} noun="shipment" rest="بانتظار تأكيدكم" />
          </div>
        )
      }
    >
      {!mayTell && <NotFromHere />}
      {result && (
        <TickResult
          done={
            result.received > 0
              ? `${counted(result.received, "shipment")} صارت بعهدتكم. تجدونها في «الشحنات».`
              : null
          }
          refused={result.refused}
        />
      )}
      <TickList
        query={portalParcelsQuery({ view: "waiting" })}
        title="ما خرج إليكم"
        about={aboutOf}
        words={{
          empty: "لا شيء ينتظر التأكيد. حين نسلّمكم شحنات تظهر هنا.",
          notHere: "ليست في ما خرج إليكم. ضعها جانباً واتصل بنا",
          tickFirst: "علّم ما وصلكم",
          save: (count) => `أكّد استلام ${counted(count, "shipment", "object")}`,
        }}
        send={receiveAll}
        onDone={setResult}
      />
    </CarrierPage>
  );
}

async function receiveAll(numbers: readonly string[]): Promise<PortalReceived> {
  const parts = await inHundreds(numbers, (some) =>
    api<PortalReceived>("/carrier-app/parcels/receive", {
      ...{ method: "POST", body: { numbers: some } },
    }),
  );
  return {
    received: parts.reduce((sum, { received }) => sum + received, 0),
    refused: parts.flatMap(({ refused }) => refused),
  };
}

const aboutOf = ({ customer, governorate, areaName, cod, givenAt }: PortalParcel): string =>
  [
    ...[customer?.name, GOVERNORATES[governorate], areaName, formatMoney(cod)],
    givenAt && `خرجت ${formatMoment(givenAt)}`,
  ]
    .filter(Boolean)
    .join("، ");
