"use client";

import { AREA_GAPS, type AreaCouriers, type AreaGap, counted } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Page } from "@/components/page";
import { Button, ListState, Panel, Row, Rows, Toggle } from "@/components/ui";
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
  const [filters, setFilters] = useFilters("branchId", "gap");
  const [ranking, setRanking] = useState<AreaCouriers>();
  const query = useQuery(areaCouriersQuery(id));
  const gap = GAPS.find((code) => code === filters.gap);
  const areas = query.data?.items ?? [];
  const shown = gap ? areas.filter((area) => hasGap(area, gap)) : areas;
  return (
    <Page
      title="من يأخذ المناطق"
      description={name}
      {...(back && { back })}
      download={{ name: "area-couriers", filters: { branchId: id, gap } }}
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
        <ListState query={query} empty={shown.length === 0} emptyText={EMPTY[gap ?? "all"]} />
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
          {area.areaName}
          {area.waiting > 0 && (
            <span className="ms-2 text-xs font-normal text-muted">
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
