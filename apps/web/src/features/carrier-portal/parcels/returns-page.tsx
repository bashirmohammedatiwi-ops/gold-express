"use client";

import { counted, GOVERNORATES, type PortalParcel, type PortalSentBack } from "@dahab/shared";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { CountedHeadline } from "@/components/counted-headline";
import { Dot, ListState, LoadMore, Panel, PanelTitle, Row, Rows, textLink } from "@/components/ui";
import { api } from "@/lib/api";
import { formatMoment } from "@/lib/format";
import { NotFromHere } from "../home-page";
import { portalHomeQuery, portalParcelsQuery, useCarrierUser } from "../queries";
import { CarrierPage } from "../shell/page";
import { reasonText } from "./say-dialog";
import { inHundreds, TickList, TickResult } from "./tick-list";

/** طريق الراجع بطرفيه: ما يعيدونه، وما أعادوه وننتظر أن نمسحه. مسحنا وحده يخرجه من عهدتهم */
export function ReturnsPage() {
  const { mayTell } = useCarrierUser();
  const counts = useQuery(portalHomeQuery).data?.counts;
  const [result, setResult] = useState<PortalSentBack>();
  return (
    <CarrierPage
      title="الراجع"
      download={{ name: "portal-parcels", filters: { view: "to_return" } }}
      header={
        counts &&
        counts.to_return > 0 && (
          <div className="pb-4.5">
            <CountedHeadline count={counts.to_return} noun="shipment" rest="ترجع إلينا" />
          </div>
        )
      }
    >
      {!mayTell && <NotFromHere />}
      {result && (
        <TickResult
          done={
            result.sentBack > 0
              ? `سجّلنا أنكم أعدتم ${counted(result.sentBack, "shipment", "object")}. تخرج من عهدتكم حين نمسحها في مخزننا.`
              : null
          }
          refused={result.refused}
        />
      )}
      <TickList
        query={portalParcelsQuery({ view: "to_return" })}
        title="ما ترجعونه إلينا"
        about={aboutOf}
        words={{
          empty: "لا شحنة ترجع إلينا الآن. ما لن يُسلَّم تسجلونه من «الشحنات»، فيظهر هنا.",
          notHere: "ليست في ما ترجعونه. سجّلوا أولاً أنها لن تُسلَّم",
          tickFirst: "علّموا ما تعيدونه معكم",
          save: (count) => `سجّل أنكم أعدتم ${counted(count, "shipment", "object")}`,
        }}
        send={sendAll}
        onDone={setResult}
      />
      <OnWayBack />
    </CarrierPage>
  );
}

/** قالوا إنهم أعادوها ولم نمسحها. ما يطول هنا يُسأل عنه قبل التسوية لا بعدها */
function OnWayBack() {
  const query = useInfiniteQuery(portalParcelsQuery({ view: "on_way_back" }));
  const parcels = query.data?.pages.flatMap((page) => page.items) ?? [];
  if (query.data && parcels.length === 0) return null;
  return (
    <Panel>
      <PanelTitle>أعدتموها، وننتظر أن نمسحها</PanelTitle>
      <Rows>
        {parcels.map((parcel) => (
          <Row
            key={parcel.id}
            mark={<Dot tone="warn" />}
            title={
              <Link href={`/shipments/${parcel.number}`} className={textLink}>
                <bdi>{parcel.number}</bdi>
              </Link>
            }
            detail={[
              placeOf(parcel),
              parcel.said?.saying === "returned" && `سجّلتموها ${formatMoment(parcel.said.at)}`,
              "ما زالت بعهدتكم",
            ]
              .filter(Boolean)
              .join("، ")}
          />
        ))}
      </Rows>
      <ListState query={query} empty={false} emptyText="" />
      <LoadMore query={query} />
    </Panel>
  );
}

async function sendAll(numbers: readonly string[]): Promise<PortalSentBack> {
  const parts = await inHundreds(numbers, (some) =>
    api<PortalSentBack>("/carrier-app/parcels/send-back", {
      ...{ method: "POST", body: { numbers: some } },
    }),
  );
  return {
    sentBack: parts.reduce((sum, { sentBack }) => sum + sentBack, 0),
    refused: parts.flatMap(({ refused }) => refused),
  };
}

const placeOf = ({ governorate, areaName }: PortalParcel) =>
  [GOVERNORATES[governorate], areaName].filter(Boolean).join("، ");

const aboutOf = (parcel: PortalParcel): string =>
  [
    ...[parcel.customer?.name, placeOf(parcel)],
    parcel.isPart && "قسم رجع منها",
    parcel.said?.reason && reasonText(parcel.said.reason),
  ]
    .filter(Boolean)
    .join("، ");
