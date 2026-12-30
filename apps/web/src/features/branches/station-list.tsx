"use client";

import { can, counted, STATION_KIND_LABELS } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { Plus, ScanBarcode, Store } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Badge, Button, ListState, Panel, PanelTitle, textLink } from "@/components/ui";
import { formatNumber } from "@/lib/format";
import { stationsQuery, useMe } from "@/lib/queries";
import { StationDialog } from "./station-dialog";

export function StationList({ branchId }: { branchId: number }) {
  const me = useMe();
  const query = useQuery(stationsQuery);
  const stations = query.data?.filter((station) => station.branchId === branchId) ?? [];
  const [adding, setAdding] = useState(false);
  return (
    <Panel>
      <PanelTitle
        aside={
          can(me, "stations.write") && (
            <Button variant="secondary" onClick={() => setAdding(true)}>
              <Plus aria-hidden className="size-4" />
              محطة
            </Button>
          )
        }
      >
        المحطات
      </PanelTitle>
      <ul className="divide-y divide-line">
        {stations.map((station) => {
          const Icon = station.kind === "hub" ? ScanBarcode : Store;
          return (
            <li key={station.id} className="flex items-center gap-3.5 px-5 py-3.5">
              <Icon aria-hidden className="size-5 shrink-0 text-link" />
              <span className="min-w-0 flex-1">
                {can(me, "shipments.read") ? (
                  <Link href={`/shipments?stationId=${station.id}`} className={textLink}>
                    {station.name}
                  </Link>
                ) : (
                  <b>{station.name}</b>
                )}
                <span className="block text-xs text-muted">
                  {STATION_KIND_LABELS[station.kind]}، فيها{" "}
                  {counted(station.shipmentCount, "shipment")}. الموظفون{" "}
                  {formatNumber(station.staffCount)}
                </span>
              </span>
              <Badge tone={station.isActive ? "good" : "bad"}>
                {station.isActive ? "تعمل" : "متوقفة"}
              </Badge>
            </li>
          );
        })}
      </ul>
      <ListState
        query={query}
        empty={stations.length === 0}
        emptyText="لا توجد محطات في هذا الفرع بعد."
      />
      {adding && (
        <StationDialog station={null} branchId={branchId} onClose={() => setAdding(false)} />
      )}
    </Panel>
  );
}
