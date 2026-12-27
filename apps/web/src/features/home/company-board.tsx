"use client";

import { can, newSystemOnly, type Overview } from "@dahab/shared";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import clsx from "clsx";
import { NamedOptions } from "@/components/choices";
import { Page } from "@/components/page";
import {
  Badge,
  FilterDate,
  FilterSelect,
  ListState,
  Notice,
  Panel,
  PanelTitle,
} from "@/components/ui";
import { useFilters } from "@/lib/filters";
import { formatDay, formatNumber, isoDate } from "@/lib/format";
import { branchesQuery, overviewQuery, regionsQuery, useMe } from "@/lib/queries";
import { CashPanel } from "./cash-panel";
import { DayTable } from "./day-table";
import { DecisionList } from "./decision-list";
import { useDecisions } from "./decisions";
import { NeedyBranches } from "./needy-branches";
import { RegionFigures } from "./region-figures";
import { SectionBoards } from "./section-boards";
import { type HomeFilters, StageStrip } from "./stage-strip";
import { WeekChart } from "./week-chart";

/** رئيسية من يرى أكثر من فرع. الفلتر يغير الصفحة كلها ويُحفظ في الرابط */
export function CompanyBoard() {
  const me = useMe();
  const [filters, setFilters] = useFilters("regionId", "branchId", "day");
  const query = useQuery({ ...overviewQuery(filters), placeholderData: keepPreviousData });
  const regions = useQuery(regionsQuery).data ?? [];
  const branches = (useQuery(branchesQuery).data ?? []).filter(
    (b) => !filters.regionId || String(b.regionId) === filters.regionId,
  );
  const { data } = query;
  const isToday = !filters.day || filters.day === isoDate();
  const place =
    branches.find((b) => String(b.id) === filters.branchId)?.name ??
    regions.find((r) => String(r.id) === filters.regionId)?.name ??
    me.regionName ??
    "الشركة";
  return (
    <Page
      title={`أهلاً ${me.fullName.split(" ")[0]}`}
      description={formatDay(new Date())}
      download={{ name: "overview", filters }}
      header={
        <>
          <div className="flex flex-wrap items-center gap-2.5">
            {me.scope === "company" && (
              <FilterSelect
                label="الإقليم"
                value={filters.regionId}
                onChange={(event) => setFilters({ regionId: event.target.value, branchId: "" })}
              >
                <option value="">كل الأقاليم</option>
                <NamedOptions items={regions} />
              </FilterSelect>
            )}
            <FilterSelect
              label="الفرع"
              value={filters.branchId}
              onChange={(event) => setFilters({ branchId: event.target.value })}
            >
              <option value="">كل الفروع</option>
              <NamedOptions items={branches} />
            </FilterSelect>
            <FilterDate
              label="اليوم"
              max={isoDate()}
              value={filters.day || isoDate()}
              onChange={(event) =>
                setFilters({ day: event.target.value === isoDate() ? "" : event.target.value })
              }
            />
            <p className="text-xs text-on-brand-muted">الفلتر يغيّر كل أرقام الصفحة</p>
          </div>
          {data && <StageStrip data={data} place={place} isToday={isToday} filters={filters} />}
        </>
      }
    >
      {data ? (
        <Board data={data} filters={filters} isToday={isToday} />
      ) : (
        <Panel>
          <ListState query={query} empty={false} emptyText="" />
        </Panel>
      )}
    </Page>
  );
}

function Board({
  data,
  filters,
  isToday,
}: {
  data: Overview;
  filters: HomeFilters;
  isToday: boolean;
}) {
  const decisions = useDecisions(data, filters.branchId);
  // أرقام «الآن» هذه للشركة أو لفرع، لا لإقليم اختير ولا ليوم مضى
  const isNow = isToday && !filters.regionId;
  const seesCash = can(useMe(), "money.read") && isNow;
  const partial = newSystemOnly(data.twoSystems);
  return (
    <>
      {partial && <Notice tone="neutral">{partial}.</Notice>}
      <div className="grid items-start gap-6 xl:grid-cols-[1.7fr_1fr]">
        <Panel>
          <PanelTitle
            aside={
              decisions.length > 0 && (
                <Badge tone="warn">الأمور المفتوحة: {formatNumber(decisions.length)}</Badge>
              )
            }
          >
            تحتاج قرارك
          </PanelTitle>
          <DecisionList items={decisions} withGold />
        </Panel>
        <div className="grid gap-6">
          {seesCash && <CashPanel branchId={filters.branchId} />}
          <DayTable data={data} isToday={isToday} />
        </div>
      </div>
      {isNow && <SectionBoards data={data} branchId={filters.branchId} />}
      <div
        className={clsx(
          "grid items-start gap-6",
          data.regions.length > 1 && "xl:grid-cols-[1.7fr_1fr]",
        )}
      >
        <WeekChart week={data.week} isToday={isToday} />
        {data.regions.length > 1 && <RegionFigures regions={data.regions} />}
      </div>
      {!filters.branchId && <NeedyBranches filters={filters} />}
    </>
  );
}
