"use client";

import {
  CARRIER_PARCEL_FILTERS,
  type CarrierFile,
  type CarrierParcel,
  type CarrierParcelFilter,
} from "@dahab/shared";
import { useInfiniteQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { CountedHeadline } from "@/components/counted-headline";
import { Page } from "@/components/page";
import {
  Button,
  ListState,
  LoadMore,
  Panel,
  Strip,
  Table,
  Toggle,
  textLink,
} from "@/components/ui";
import { StatusBadge } from "@/features/shipments/journey";
import { carrierParcelsQuery } from "@/lib/carrier-queries";
import { useFilters } from "@/lib/filters";
import { formatMoment, formatNumber } from "@/lib/format";
import { CarrierResultDialog } from "./carrier-result-dialog";
import { saidText } from "./carrier-words";
import { backToFile } from "./with-carrier";

const FILTERS = Object.keys(CARRIER_PARCEL_FILTERS) as CarrierParcelFilter[];

/** ما عند الشركة، ومنه يسجل موظف المتابعة ما قالته بالهاتف */
export function CarrierParcels({ carrier }: { carrier: CarrierFile }) {
  const [{ filter: asked }, setFilters] = useFilters("filter");
  const filter = FILTERS.find((one) => one === asked) ?? "held";
  const query = useInfiniteQuery(carrierParcelsQuery(carrier.id, filter));
  const parcels = query.data?.pages.flatMap((page) => page.items) ?? [];
  const [telling, setTelling] = useState<CarrierParcel>();
  return (
    <Page
      title={`شحنات ${carrier.name}`}
      back={backToFile(carrier)}
      download={{ name: "carrier-parcels", filters: { id: carrier.id, filter } }}
      header={
        <CountedHeadline
          count={carrier.held}
          noun="shipment"
          rest="بعهدتها الآن"
          figures={[{ label: "بلا خبر منذ يوم", value: formatNumber(carrier.silent) }]}
        />
      }
    >
      <Strip>
        {FILTERS.map((one) => (
          <Toggle key={one} pressed={filter === one} onChange={() => setFilters({ filter: one })}>
            {CARRIER_PARCEL_FILTERS[one]}
          </Toggle>
        ))}
      </Strip>
      <Panel>
        {parcels.length > 0 && (
          <Table head={["الشحنة", "الزبون", "المبلغ", "حالها", "آخر خبر", ""]}>
            {parcels.map((parcel) => (
              <tr key={parcel.id}>
                <td>
                  <Link href={`/shipments/${parcel.number}`} className={textLink}>
                    {parcel.number}
                  </Link>
                  {parcel.theirNumber && (
                    <span className="block text-xs text-muted">
                      عندها <bdi>{parcel.theirNumber}</bdi>
                    </span>
                  )}
                </td>
                <td>
                  {parcel.recipientName}
                  <span className="block text-xs text-muted">{parcel.areaName}</span>
                </td>
                <td className="tabular-nums">{formatNumber(parcel.codAmount)}</td>
                <td>
                  <StatusBadge
                    status={parcel.status}
                    direction={parcel.isReturning ? "return" : "forward"}
                  />
                </td>
                <td>
                  {parcel.heardAt ? formatMoment(parcel.heardAt) : "لا خبر بعد"}
                  {parcel.lastCode && (
                    <span className="block text-xs text-muted">
                      قالت: <bdi>{saidText(carrier.link, parcel.lastCode)}</bdi>
                    </span>
                  )}
                </td>
                <td className="text-end">
                  {carrier.can.follow && filter !== "ended" && (
                    <Button
                      variant="quiet"
                      aria-label={`سجل خبراً عن ${parcel.number}`}
                      onClick={() => setTelling(parcel)}
                    >
                      سجل خبراً
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </Table>
        )}
        <ListState query={query} empty={parcels.length === 0} emptyText="لا شحنات هنا." />
        <LoadMore query={query} />
      </Panel>
      {telling && (
        <CarrierResultDialog
          carrierId={carrier.id}
          parcel={telling}
          onClose={() => setTelling(undefined)}
        />
      )}
    </Page>
  );
}
