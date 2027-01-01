"use client";

import {
  AREA_GAPS,
  type AreaCouriers,
  type AreaGap,
  counted,
  placeKey,
  ZONE_CODES,
  ZONE_NAMES,
  zoneOf,
} from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { LabelOptions } from "@/components/choices";
import { Page } from "@/components/page";
import { PhoneFilters } from "@/components/phone-filters";
import {
  Button,
  FilterSelect,
  ListState,
  Panel,
  Row,
  Rows,
  SearchInput,
  Toggle,
} from "@/components/ui";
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
  all: "لا منطقة لهذا الفرع بعد. تضيفها الإدارة في شاشة «المناطق».",
  no_courier: "لكل منطقة مندوب.",
  no_priority: "لكل منطقة فيها مندوب ترتيب.",
};

const searchKey = (text: string) => placeKey(text.toLowerCase().replace(/[ـً-ٰٟ]/g, ""));

function AreaTotals({ areas }: { areas: AreaCouriers[] }) {
  const couriers = new Set<string>();
  let waiting = 0;
  for (const area of areas) {
    waiting += area.waiting;
    for (const { courierId } of area.couriers) couriers.add(courierId);
  }
  return (
    <dl
      aria-label="إجمالي المناطق المعروضة"
      aria-live="polite"
      className="flex flex-wrap gap-x-5 gap-y-1 text-sm"
    >
      {(
        [
          ["المناطق", areas.length],
          ["شحنات تنتظر", waiting],
          ["مندوبون مختلفون", couriers.size],
        ] as const
      ).map(([label, value]) => (
        <div key={label} className="flex gap-1.5">
          <dt className="text-muted">{label}</dt>
          <dd className="font-bold tabular-nums">{formatNumber(value)}</dd>
        </div>
      ))}
    </dl>
  );
}

/** كل منطقة ومن يأخذها بالترتيب. الاقتراح يبدأ بالأول ما دام له مكان */
export function AreasBoard({ branch: { id, name, back } }: { branch: WorkBranch }) {
  const mayRank = worksAt(useMe(), id, "couriers.supervise");
  const [filters, setFilters] = useFilters("branchId", "gap", "zone");
  const [search, setSearch] = useState("");
  const [waitingOnly, setWaitingOnly] = useState(false);
  const [sort, setSort] = useState("waiting");
  const [ranking, setRanking] = useState<AreaCouriers>();
  const query = useQuery(areaCouriersQuery(id));
  const gap = GAPS.find((code) => code === filters.gap);
  const areas = query.data?.items ?? [];
  const zone = ZONE_CODES.find((code) => code === filters.zone);
  const term = searchKey(search);
  // أعداد النواقص في الاستجابة للفرع كله. نعيد حسابها للموقع والبحث قبل تطبيق نوع النقص.
  const matches = areas.filter(
    (area) =>
      (!zone || zoneOf(area.isCenter) === zone) &&
      (!waitingOnly || area.waiting > 0) &&
      (!term ||
        searchKey(area.areaName).includes(term) ||
        area.couriers.some((courier) => searchKey(courier.courierName).includes(term))),
  );
  const shown = matches.filter((area) => !gap || hasGap(area, gap));
  // الترتيب الأصلي من الخادم بالأكثر انتظاراً، ويُحفظ عند تعادل التغطية.
  if (sort === "name") shown.sort((a, b) => a.areaName.localeCompare(b.areaName, "ar"));
  if (sort === "coverage") shown.sort((a, b) => a.couriers.length - b.couriers.length);
  const localFilter = !!term || waitingOnly;
  const isFiltered = areas.length > 0 && (zone !== undefined || localFilter);
  function clear() {
    setSearch("");
    setWaitingOnly(false);
    setSort("waiting");
    setFilters({ gap: "", zone: "" });
  }
  return (
    <Page
      title="توزيع المندوبين على المناطق"
      description={name}
      {...(back && { back })}
      download={{ name: "area-couriers", filters: { branchId: id, gap, zone } }}
    >
      <Panel className="grid grid-cols-1 gap-3 p-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <SearchInput label="اسم المنطقة أو المندوب" value={search} onChange={setSearch} />
          <PhoneFilters chosen={[zone, sort !== "waiting"]}>
            <FilterSelect
              label="الموقع"
              value={zone ?? ""}
              onChange={(event) => setFilters({ zone: event.target.value })}
            >
              <option value="">المركز والأطراف</option>
              <LabelOptions labels={ZONE_NAMES} />
            </FilterSelect>
            <FilterSelect
              label="ترتيب المناطق"
              value={sort}
              onChange={(event) => setSort(event.target.value)}
            >
              <option value="waiting">الأكثر انتظاراً</option>
              <option value="coverage">الأقل مندوبين</option>
              <option value="name">اسم المنطقة</option>
            </FilterSelect>
          </PhoneFilters>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Toggle pressed={!gap} onChange={() => setFilters({ gap: "" })}>
            كل المناطق {query.data && formatNumber(matches.length)}
          </Toggle>
          {GAPS.map((code) => (
            <Toggle key={code} pressed={code === gap} onChange={() => setFilters({ gap: code })}>
              {AREA_GAPS[code]}{" "}
              {query.data && formatNumber(matches.filter((area) => hasGap(area, code)).length)}
            </Toggle>
          ))}
          <Toggle pressed={waitingOnly} onChange={setWaitingOnly}>
            فيها شحنات تنتظر
          </Toggle>
          {(gap || zone || search || waitingOnly || sort !== "waiting") && (
            <Button variant="quiet" onClick={clear}>
              مسح التصفية
            </Button>
          )}
        </div>
        {query.data && <AreaTotals areas={shown} />}
        {localFilter && (
          <p className="text-xs text-muted">
            يشمل العدد جميع مندوبي المناطق المطابقة دون تكرار. البحث وشرط الانتظار للعرض فقط.
            التنزيل حسب الموقع ونوع النقص.
          </p>
        )}
      </Panel>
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
              تنتظر {counted(area.waiting, "shipment")}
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
