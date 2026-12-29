"use client";

import type { Dispatch, DispatchArea } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { ScanBarcode } from "lucide-react";
import { useState } from "react";
import { Page } from "@/components/page";
import {
  Button,
  ButtonLink,
  FilterDate,
  FormError,
  Headline,
  ListState,
  Panel,
} from "@/components/ui";
import type { WorkBranch } from "@/components/with-branch";
import { api } from "@/lib/api";
import { useFilters } from "@/lib/filters";
import { formatNumber, isoDate } from "@/lib/format";
import { useMe, useSave } from "@/lib/queries";
import { worksAt } from "@/lib/work";
import { dispatchQuery, workRulesQuery } from "@/lib/work-queries";
import { AreaCard } from "./area-card";
import { dayName, defaultDay } from "./dispatch-day";
import { MoveDialog } from "./move-dialog";
import { hasRoom } from "./room-text";
import { StartPickDialog } from "./start-pick-dialog";
import { UnknownArea } from "./unplanned";

/** ما له مندوب يعرف منطقته يوزعه النظام، والباقي يقرره المشرف */
const isSuggestible = ({ unplanned, candidates }: DispatchArea): boolean =>
  unplanned > 0 && candidates.some((one) => one.knowsArea && hasRoom(one));

/** ما في المخزن حسب منطقته: ما لا يعرفه أحد أولاً، ثم بطاقة لكل منطقة ومن يأخذها */
export function DispatchBoard({ branch: { id, name, back } }: { branch: WorkBranch }) {
  const mayPlan = worksAt(useMe(), id, "couriers.supervise");
  const [filters, setFilters] = useFilters("branchId", "day");
  const calendar = useQuery(workRulesQuery(id)).data;
  const day = filters.day || (calendar ? defaultDay(calendar) : isoDate());
  const query = useQuery({ ...dispatchQuery(id, day), enabled: calendar !== undefined });
  const suggest = useSave(() =>
    api("/dispatch/suggest", { method: "POST", body: { branchId: id, day } }),
  );
  const [isPicking, setPicking] = useState(false);
  const [moving, setMoving] = useState<DispatchArea>();
  const { data } = query;
  const place = mayPlan ? { branchId: id, day } : undefined;
  const areas = (data?.areas ?? []).toSorted(
    (a, b) => Number(b.unplanned > 0) - Number(a.unplanned > 0) || b.count - a.count,
  );
  const unknown = areas.find((area) => area.unplanned > 0 && !isSuggestible(area));
  // ما وُزع بعضه تبقى بطاقته، ليُرى من أخذه ويُغيّر
  const cards = areas.filter((area) => area !== unknown || area.planned.length > 0);
  const loads = loadsOf(areas);
  return (
    <Page
      title={`توزيع ${dayName(day)}`}
      description={name}
      {...(back && { back })}
      download={{ name: "dispatch", filters: { branchId: id, day } }}
      actions={
        <>
          {mayPlan && areas.some(isSuggestible) && (
            <Button
              variant="gold"
              busy={suggest.isPending}
              onClick={() => suggest.mutate(undefined)}
              className="max-sm:w-full"
            >
              وزّعها حسب المناطق
            </Button>
          )}
          {mayPlan && (
            <Button variant="secondary" onClick={() => setPicking(true)}>
              <ScanBarcode aria-hidden className="size-4.5" />
              أسند بالمسح
            </Button>
          )}
          {/* مدير الفرع يفتحها من شريط القسم */}
          {back && (
            <ButtonLink href={`/dispatch/areas?branchId=${id}`}>
              توزيع المندوبين على المناطق
            </ButtonLink>
          )}
          <FilterDate
            label="يوم التوزيع"
            min={isoDate()}
            value={day}
            onChange={(event) => setFilters({ day: event.target.value })}
          />
        </>
      }
      header={data && <Totals board={data} />}
    >
      <FormError error={suggest.error} />
      {unknown && <UnknownArea area={unknown} place={place} />}
      {cards.length > 0 && (
        <div className="grid gap-4.5 sm:grid-cols-2 xl:grid-cols-3">
          {cards.map((area) => (
            <AreaCard
              key={area.areaId}
              area={area}
              loads={loads}
              place={place}
              onChange={() => setMoving(area)}
            />
          ))}
        </div>
      )}
      {(!data || data.total === 0) && (
        <Panel>
          <ListState
            query={query}
            empty={data?.total === 0}
            emptyText="لا توجد في المخزن شحنة تنتظر التوزيع."
          />
        </Panel>
      )}
      {isPicking && place && <StartPickDialog place={place} onClose={() => setPicking(false)} />}
      {moving && (
        <MoveDialog area={moving} branchId={id} day={day} onClose={() => setMoving(undefined)} />
      )}
    </Page>
  );
}

function Totals({ board: { total, unplanned, areas } }: { board: Dispatch }) {
  const couriers = new Set(areas.flatMap(({ planned }) => planned.map((one) => one.courierId)));
  return (
    <Headline
      value={formatNumber(total)}
      label="شحنة في المخزن"
      figures={[
        { label: "موزعة", value: formatNumber(total - unplanned) },
        { label: "بلا مندوب", value: formatNumber(unplanned), isAlert: unplanned > 0 },
        { label: "المندوبون", value: formatNumber(couriers.size) },
      ]}
    />
  );
}

/** حمولة كل مندوب في اليوم: ما وُزع عليه في كل المناطق وما بقي له من مكان */
function loadsOf(areas: DispatchArea[]): Map<string, number> {
  const loads = new Map<string, number>();
  const rooms = new Map(
    areas.flatMap(({ candidates }) => candidates.map((one) => [one.courierId, one.room])),
  );
  for (const { courierId, count } of areas.flatMap(({ planned }) => planned)) {
    loads.set(courierId, (loads.get(courierId) ?? rooms.get(courierId) ?? 0) + count);
  }
  return loads;
}
