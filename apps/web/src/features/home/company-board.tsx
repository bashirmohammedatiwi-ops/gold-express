"use client";

import { can, newSystemOnly, type Overview } from "@dahab/shared";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import clsx from "clsx";
import { NamedOptions } from "@/components/choices";
import { FiltersButton } from "@/components/filters-button";
import { Page } from "@/components/page";
import {
  Badge,
  ListState,
  Notice,
  Panel,
  PanelTitle,
  SelectField,
  TextField,
} from "@/components/ui";
import { useFilters } from "@/lib/filters";
import { formatDay, formatNumber, isoDate } from "@/lib/format";
import { branchesQuery, overviewQuery, regionsQuery, useMe } from "@/lib/queries";
import { CashPanel } from "./cash-panel";
import { DayTable } from "./day-table";
import { DecisionWork } from "./decision-work";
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
  const branch = branches.find(({ id }) => String(id) === filters.branchId);
  const region = regions.find(({ id }) => String(id) === filters.regionId);
  const place = branch?.name ?? region?.name ?? me.regionName ?? "الشركة";
  return (
    <Page
      title={`أهلاً ${me.fullName.split(" ")[0]}`}
      description={formatDay(new Date())}
      download={{ name: "overview", filters }}
      actions={
        <FiltersButton
          title="أرقام أي مكان وأي يوم؟"
          empty="كل الفروع، اليوم"
          chosen={[
            branch?.name ?? region?.name ?? "كل الفروع",
            isToday ? "اليوم" : formatDay(new Date(`${filters.day}T12:00:00`)),
          ]}
        >
          {me.scope === "company" && (
            <SelectField
              label="الإقليم"
              value={filters.regionId}
              onChange={(event) => setFilters({ regionId: event.target.value, branchId: "" })}
            >
              <option value="">كل الأقاليم</option>
              <NamedOptions items={regions} />
            </SelectField>
          )}
          <SelectField
            label="الفرع"
            value={filters.branchId}
            onChange={(event) => setFilters({ branchId: event.target.value })}
          >
            <option value="">كل الفروع</option>
            <NamedOptions items={branches} />
          </SelectField>
          <TextField
            label="اليوم"
            type="date"
            max={isoDate()}
            value={filters.day || isoDate()}
            onChange={(event) =>
              setFilters({ day: event.target.value === isoDate() ? "" : event.target.value })
            }
          />
        </FiltersButton>
      }
      header={data && <StageStrip data={data} place={place} isToday={isToday} filters={filters} />}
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
        <DecisionWork items={decisions} />
      </Panel>
      <div className={clsx("grid items-start gap-4.5", seesCash && "xl:grid-cols-2")}>
        {seesCash && <CashPanel branchId={filters.branchId} />}
        <DayTable data={data} isToday={isToday} />
      </div>
      {isNow && <SectionBoards data={data} branchId={filters.branchId} />}
      <div
        className={clsx(
          "grid items-start gap-4.5",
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
