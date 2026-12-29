"use client";

import {
  AREA_GAPS,
  type AreaCouriers,
  type AreaGap,
  counted,
  ZONE_CODES,
  ZONE_NAMES,
  zoneOf,
} from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { LabelOptions } from "@/components/choices";
import { Page } from "@/components/page";
import { Button, FilterSelect, ListState, Panel, Row, Rows, Toggle } from "@/components/ui";
import type { WorkBranch } from "@/components/with-branch";
import { useFilters } from "@/lib/filters";
import { formatNumber } from "@/lib/format";
import { useMe } from "@/lib/queries";
import { worksAt } from "@/lib/work";
import { areaCouriersQuery } from "@/lib/work-queries";
import { hasGap, othersOf, rankedOf } from "./area-order";
import { RankDialog } from "./rank-dialog";

const GAPS = Object.keys(AREA_GAPS) as AreaGap[];
const EMPTY: Record<AreaGap | "all", string> = {
  all: "لا منطقة لهذا الفرع بعد. تُضاف من الإعدادات.",
  no_courier: "لكل منطقة مندوب.",
  no_priority: "لكل منطقة فيها مندوب ترتيب.",
};

/** كل منطقة ومن يأخذها بالترتيب. الاقتراح يبدأ بالأول ما دام له مكان */
export function AreasBoard({ branch: { id, name, back } }: { branch: WorkBranch }) {
  const mayRank = worksAt(useMe(), id, "couriers.supervise");
  const [filters, setFilters] = useFilters("branchId", "gap", "zone");
  const [ranking, setRanking] = useState<AreaCouriers>();
  const query = useQuery(areaCouriersQuery(id));
  const gap = GAPS.find((code) => code === filters.gap);
  const areas = query.data?.items ?? [];
  const zone = ZONE_CODES.find((code) => code === filters.zone);
  const shown = areas.filter(
    (area) => (!gap || hasGap(area, gap)) && (!zone || zoneOf(area.isCenter) === zone),
  );
  const isFiltered = areas.length > 0 && zone !== undefined;
  return (
    <Page
      title="توزيع المندوبين على المناطق"
      description={name}
      {...(back && { back })}
      download={{ name: "area-couriers", filters: { branchId: id, gap, zone } }}
    >
      <div className="flex flex-wrap gap-2.5">
        <Toggle pressed={!gap} onChange={() => setFilters({ gap: "" })}>
          كل المناطق
        </Toggle>
        {GAPS.map((code) => (
          <Toggle key={code} pressed={code === gap} onChange={() => setFilters({ gap: code })}>
            {AREA_GAPS[code]} {query.data && formatNumber(query.data.gaps[code])}
          </Toggle>
        ))}
        <FilterSelect
          label="الموقع"
          value={zone ?? ""}
          onChange={(event) => setFilters({ zone: event.target.value })}
        >
          <option value="">المركز والأطراف</option>
          <LabelOptions labels={ZONE_NAMES} />
        </FilterSelect>
      </div>
      <Panel>
        {shown.length > 0 && (
          <Rows>
            {shown.map((area) => (
              <AreaRow
                key={area.areaId}
                area={area}
                {...(mayRank && { onRank: () => setRanking(area) })}
              />
            ))}
          </Rows>
        )}
        <ListState
          query={query}
          empty={shown.length === 0}
          emptyText={isFiltered ? "لا منطقة بهذا الاختيار." : EMPTY[gap ?? "all"]}
        />
      </Panel>
      {ranking && <RankDialog area={ranking} branchId={id} onClose={() => setRanking(undefined)} />}
    </Page>
  );
}

function AreaRow({ area, onRank }: { area: AreaCouriers; onRank?: () => void }) {
  const others = othersOf(area);
  return (
    <Row
      title={
        <>
          {area.areaName}{" "}
          {!area.isCenter && <span className="ms-1 text-xs font-normal text-muted">الأطراف</span>}{" "}
          {area.waiting > 0 && (
            <span className="ms-1 text-xs font-normal text-muted">
              {counted(area.waiting, "shipment")} تنتظر
            </span>
          )}
        </>
      }
      detail={
        area.couriers.length === 0 ? (
          <b className="text-bad">بلا مندوب</b>
        ) : (
          <>
            {rankedOf(area).map(({ courierId, courierName }, i) => (
              <span key={courierId} className="me-3 inline-block">
                <b className="text-link tabular-nums">{formatNumber(i + 1)}</b> {courierName}
              </span>
            ))}
            {others.length > 0 && (
              <span className="inline-block">
                بلا أولوية: {others.map(({ courierName }) => courierName).join("، ")}
              </span>
            )}
          </>
        )
      }
      aside={
        onRank && (
          <Button variant="secondary" aria-label={`رتّب ${area.areaName}`} onClick={onRank}>
            رتّب
          </Button>
        )
      }
    />
  );
}
