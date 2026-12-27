"use client";

import type { DispatchArea } from "@dahab/shared";
import { counted } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Page } from "@/components/page";
import {
  Button,
  Dot,
  FilterDate,
  FormError,
  ListState,
  Panel,
  PanelTitle,
  Row,
  Rows,
  StickyBar,
} from "@/components/ui";
import type { WorkBranch } from "@/components/with-branch";
import { api } from "@/lib/api";
import { useFilters } from "@/lib/filters";
import { formatNumber, isoDate } from "@/lib/format";
import { useMe, useSave } from "@/lib/queries";
import { worksAt } from "@/lib/work";
import { dispatchQuery, workRulesQuery } from "@/lib/work-queries";
import { dayName, defaultDay } from "./dispatch-day";
import { MoveDialog } from "./move-dialog";
import { hasRoom } from "./room-text";
import { UnplannedArea } from "./unplanned-area";

/** ما في المخزن حسب منطقته: غير الموزع أولاً ومعه من يستطيع أخذه، ثم الموزع */
export function DispatchBoard({ branch: { id, name, back } }: { branch: WorkBranch }) {
  const mayPlan = worksAt(useMe(), id, "couriers.supervise");
  const [filters, setFilters] = useFilters("branchId", "day");
  const calendar = useQuery(workRulesQuery(id)).data;
  const day = filters.day || (calendar ? defaultDay(calendar) : isoDate());
  const query = useQuery({ ...dispatchQuery(id, day), enabled: calendar !== undefined });
  const suggest = useSave(() =>
    api("/dispatch/suggest", { method: "POST", body: { branchId: id, day } }),
  );
  const [chosen, setChosen] = useState<number>();
  const [moving, setMoving] = useState<DispatchArea>();
  const { data } = query;
  const unplanned = data?.areas.filter((area) => area.unplanned > 0) ?? [];
  // واحدة مفتوحة، وبعد توزيعها تُفتح التالية وحدها
  const current = unplanned.find(({ areaId }) => areaId === chosen) ?? unplanned[0];
  const planned = data?.areas.filter((area) => area.planned.length > 0) ?? [];
  // ما له مندوب يعرف منطقته يوزعه النظام، والباقي يقرره المشرف
  const suggestible = unplanned.filter((area) =>
    area.candidates.some((one) => one.knowsArea && hasRoom(one)),
  );
  return (
    <Page
      narrow
      title={`توزيع ${dayName(day)}`}
      description={data ? `${name}، ${counted(data.total, "shipment")} في المخزن` : name}
      {...(back && { back })}
      download={{ name: "dispatch", filters: { branchId: id, day } }}
      actions={
        <FilterDate
          label="يوم التوزيع"
          min={isoDate()}
          value={day}
          onChange={(event) => setFilters({ day: event.target.value })}
        />
      }
    >
      {current && (
        <UnplannedArea
          key={current.areaId}
          area={current}
          branchId={id}
          day={day}
          mayPlan={mayPlan}
        />
      )}
      {unplanned.length > 1 && (
        <Panel>
          <PanelTitle>مناطق أخرى بلا مندوب</PanelTitle>
          <Rows>
            {unplanned
              .filter((area) => area !== current)
              .map((area) => (
                <Row
                  key={area.areaId}
                  mark={<Dot tone="warn" />}
                  title={`${area.areaName} ${formatNumber(area.unplanned)}`}
                  aside={
                    <Button
                      variant="quiet"
                      aria-label={`مندوبو ${area.areaName}`}
                      onClick={() => setChosen(area.areaId)}
                    >
                      اختر المندوب
                    </Button>
                  }
                />
              ))}
          </Rows>
        </Panel>
      )}
      {planned.length > 0 && data && (
        <Panel>
          <PanelTitle>موزعة: {formatNumber(data.total - data.unplanned)}</PanelTitle>
          <Rows>
            {planned.map((area) => (
              <Row
                key={area.areaId}
                mark={<Dot tone="good" />}
                title={`${area.areaName} ${formatNumber(area.count - area.unplanned)}`}
                detail={area.planned
                  .map(({ courierName, count, overCash }) =>
                    [`${courierName} ${formatNumber(count)}`, overCash && "(فوق حد نقده)"]
                      .filter(Boolean)
                      .join(" "),
                  )
                  .join("، ")}
                aside={
                  mayPlan && (
                    <Button
                      variant="quiet"
                      aria-label={`غيّر توزيع ${area.areaName}`}
                      onClick={() => setMoving(area)}
                    >
                      غيّر
                    </Button>
                  )
                }
              />
            ))}
          </Rows>
        </Panel>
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
      <FormError error={suggest.error} />
      {mayPlan && suggestible.length > 0 && (
        <StickyBar stick="sticky bottom-0 max-lg:bottom-15" className="bg-page py-2">
          <Button
            size="main"
            variant="gold"
            busy={suggest.isPending}
            onClick={() => suggest.mutate(undefined)}
            className="max-sm:w-full"
          >
            وزّعها على من يعرف مناطقها
          </Button>
        </StickyBar>
      )}
      {moving && (
        <MoveDialog area={moving} branchId={id} day={day} onClose={() => setMoving(undefined)} />
      )}
    </Page>
  );
}
