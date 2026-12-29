"use client";

import { can, newSystemOnly, type Overview, onlyReads } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import clsx from "clsx";
import { NamedOptions } from "@/components/choices";
import { FiltersButton } from "@/components/filters-button";
import { Page } from "@/components/page";
import {
  Badge,
  ButtonLink,
  DateField,
  ListState,
  Notice,
  Panel,
  PanelTitle,
  SelectField,
} from "@/components/ui";
import { queryString } from "@/lib/api";
import { useFilters } from "@/lib/filters";
import { formatDay, formatNumber, isoDate } from "@/lib/format";
import { branchesQuery, overviewQuery, regionsQuery, useMe } from "@/lib/queries";
import { CashPanel } from "./cash-panel";
import { DayTable } from "./day-table";
import { DecisionWork } from "./decision-work";
import { useDecisions } from "./decisions";
import { HomeShortcuts } from "./home-shortcuts";
import { NeedyBranches } from "./needy-branches";
import { RegionFigures } from "./region-figures";
import { SectionBoards } from "./section-boards";
import { type HomeFilters, StageStrip } from "./stage-strip";
import { WeekChart } from "./week-chart";

/** رئيسية من يرى أكثر من فرع. الفلتر يغير الصفحة كلها ويُحفظ في الرابط */
export function CompanyBoard() {
  const me = useMe();
  const [filters, setFilters] = useFilters("regionId", "branchId", "day");
  // لا نعرض أرقام الفرع السابق تحت عنوان الفرع الجديد أثناء انتقال المرشّح.
  const query = useQuery(overviewQuery(filters));
  const mayBrowse = can(me, "branches.read");
  const regions =
    useQuery({ ...regionsQuery, enabled: mayBrowse && me.scope === "company" }).data ?? [];
  const branches = (useQuery({ ...branchesQuery, enabled: mayBrowse }).data ?? []).filter(
    (b) => !filters.regionId || String(b.regionId) === filters.regionId,
  );
  const { data } = query;
  const isToday = !filters.day || filters.day === isoDate();
  const branch = branches.find(({ id }) => String(id) === filters.branchId);
  const region = regions.find(({ id }) => String(id) === filters.regionId);
  const place = filters.branchId
    ? (branch?.name ?? "الفرع المختار")
    : filters.regionId
      ? (region?.name ?? "الإقليم المختار")
      : (me.regionName ?? "الشركة");
  return (
    <Page
      title={`أهلاً ${me.fullName.split(" ")[0]}`}
      description={isToday ? formatDay(new Date()) : formatDay(new Date(`${filters.day}T12:00:00`))}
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
          {mayBrowse && me.scope === "company" && (
            <SelectField
              label="الإقليم"
              value={filters.regionId}
              onChange={(event) => setFilters({ regionId: event.target.value, branchId: "" })}
            >
              <option value="">كل الأقاليم</option>
              <NamedOptions items={regions} />
            </SelectField>
          )}
          {mayBrowse && (
            <SelectField
              label="الفرع"
              value={filters.branchId}
              onChange={(event) => setFilters({ branchId: event.target.value })}
            >
              <option value="">كل الفروع</option>
              <NamedOptions items={branches} />
            </SelectField>
          )}
          <DateField
            label="اليوم"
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
        <>
          {!isToday && (
            <div className="card flex flex-wrap items-center justify-between gap-3 p-4">
              <div>
                <p className="font-bold">عرض يوم سابق</p>
                <p className="text-sm text-muted">
                  مراحل الشحنات أعلاه لحظية. الجدول ومخطط الأسبوع يعرضان أرقام الفترة المختارة.
                </p>
              </div>
              <ButtonLink
                href={`/${queryString({ branchId: filters.branchId, regionId: filters.regionId })}`}
                variant="secondary"
              >
                العودة إلى اليوم
              </ButtonLink>
            </div>
          )}
          <Board data={data} filters={filters} isToday={isToday} />
        </>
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
  // أرقام «الآن» هذه للشركة أو لفرع، لا لإقليم اختير ولا ليوم مضى
  const isNow = isToday && !filters.regionId;
  const me = useMe();
  const seesCash = can(me, "money.read") && isNow;
  // من يتابع ولا يقرر لا يُقال له إن شيئاً ينتظره
  const decides = isToday && !onlyReads(me);
  const partial = newSystemOnly(data.twoSystems);
  return (
    <>
      {partial && <Notice tone="neutral">{partial}.</Notice>}
      {isNow && !filters.branchId && <HomeShortcuts />}
      {decides && <Decisions key={JSON.stringify(filters)} data={data} filters={filters} />}
      <div className={clsx("grid gap-4.5", seesCash && "xl:grid-cols-2")}>
        {seesCash && <CashPanel branchId={filters.branchId} />}
        <DayTable data={data} isToday={isToday} />
      </div>
      {isNow && <SectionBoards data={data} branchId={filters.branchId} />}
      <div className={clsx("grid gap-4.5", data.regions.length > 1 && "xl:grid-cols-[1.7fr_1fr]")}>
        <WeekChart week={data.week} isToday={isToday} place={filters} />
        {data.regions.length > 1 && <RegionFigures regions={data.regions} day={filters.day} />}
      </div>
      {!filters.branchId && can(me, "branches.read") && (
        <NeedyBranches key={`${filters.regionId}:${filters.day}`} filters={filters} />
      )}
    </>
  );
}

function Decisions({ data, filters }: { data: Overview; filters: HomeFilters }) {
  const decisions = useDecisions(data, filters);
  return (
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
  );
}
