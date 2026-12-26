"use client";

import { can, STATION_KIND_LABELS, type Station } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { Pencil, Plus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { BranchFilter } from "@/components/choices";
import { Page } from "@/components/page";
import { SectionTabs } from "@/components/section-tabs";
import { Badge, Button, ListState, Panel, SearchInput, Table, textLink } from "@/components/ui";
import { StationDialog } from "@/features/branches/station-dialog";
import { useFilters } from "@/lib/filters";
import { formatNumber } from "@/lib/format";
import { STORE_TABS } from "@/lib/nav-tabs";
import { stationsQuery, useMe } from "@/lib/queries";

export default function StationsPage() {
  const me = useMe();
  const canWrite = can(me, "stations.write");
  const query = useQuery(stationsQuery);
  const [{ branchId }, setFilters] = useFilters("branchId");
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState<Station | "new">();
  const stations = (query.data ?? []).filter(
    (station) =>
      (!branchId || String(station.branchId) === branchId) && station.name.includes(search.trim()),
  );
  return (
    <Page
      title="المحطات"
      description="نقاط الاستلام ومراكز الفرز داخل الفروع"
      download={{ name: "stations", filters: { branchId } }}
      header={<SectionTabs label="شاشات العمليات" tabs={STORE_TABS} />}
      actions={
        canWrite && (
          <Button onClick={() => setOpen("new")}>
            <Plus aria-hidden className="size-4" />
            محطة جديدة
          </Button>
        )
      }
    >
      <Panel>
        <div className="flex flex-wrap gap-2.5 border-b border-line p-4">
          <SearchInput label="اسم المحطة" value={search} onChange={setSearch} />
          <BranchFilter value={branchId} onChange={(next) => setFilters({ branchId: next })} />
        </div>
        {stations.length > 0 && (
          <Table head={["المحطة", "النوع", "الفرع", "شحنات فيها الآن", "الفريق", "الحالة", ""]}>
            {stations.map((station) => (
              <tr key={station.id}>
                <td>
                  <span className="font-semibold">{station.name}</span>
                  <span className="block text-xs text-muted">{station.address}</span>
                </td>
                <td>{STATION_KIND_LABELS[station.kind]}</td>
                <td>{station.branchName}</td>
                <td>
                  <Link href={`/shipments?stationId=${station.id}`} className={textLink}>
                    {formatNumber(station.shipmentCount)}
                  </Link>
                </td>
                <td className="tabular-nums">{formatNumber(station.staffCount)}</td>
                <td>
                  <Badge tone={station.isActive ? "good" : "bad"}>
                    {station.isActive ? "تعمل" : "متوقفة"}
                  </Badge>
                </td>
                <td className="text-end">
                  {canWrite && (
                    <Button
                      variant="quiet"
                      aria-label={`تعديل ${station.name}`}
                      onClick={() => setOpen(station)}
                    >
                      <Pencil aria-hidden className="size-4" />
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </Table>
        )}
        <ListState
          query={query}
          empty={stations.length === 0}
          emptyText="لا توجد محطات هنا. الفرع يعمل بدونها، وتُضاف عند الحاجة."
        />
      </Panel>
      {open && (
        <StationDialog
          station={open === "new" ? null : open}
          {...(me.branchId === null ? {} : { branchId: me.branchId })}
          onClose={() => setOpen(undefined)}
        />
      )}
    </Page>
  );
}
