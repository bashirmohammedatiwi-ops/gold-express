"use client";

import { can, newSystemOnly, type Overview, onlyReads } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import clsx from "clsx";
import { NamedOptions } from "@/components/choices";
import { FiltersButton } from "@/components/filters-button";
import { Page } from "@/components/page";
import {
  Button,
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
import { formatDay, isoDate } from "@/lib/format";
import { branchesQuery, overviewQuery, regionsQuery, useMe } from "@/lib/queries";
import { CashPanel } from "./cash-panel";
import { DayTable } from "./day-table";
import {
  DecisionHealth,
  incomplete,
  lostConnection,
  newHealth,
  OfflineDecisions,
} from "./decision-health";
import { DecisionWork } from "./decision-work";
import { useDecisions } from "./decisions";
import { FirstBranch } from "./first-branch";
import { HomeShortcuts } from "./home-shortcuts";
import { NeedyBranches } from "./needy-branches";
import { RegionFigures } from "./region-figures";
import { SectionBoards } from "./section-boards";
import { type HomeFilters, StageStrip } from "./stage-strip";
import { WeekChart } from "./week-chart";

/** لا نحتاج دليل الشركة لعرض أرقامها. نحمّله عند الاختيار أو لتسمية المكان المحدد في الرابط. */
function useLocations({ regionId, branchId }: HomeFilters, choosing = false) {
  const me = useMe();
  const mayBrowse = can(me, "branches.read");
  const mayChooseRegion = mayBrowse && me.scope === "company";
  const regionQuery = useQuery({
    ...regionsQuery,
    enabled: mayChooseRegion && (choosing || !!regionId),
  });
  const branchQuery = useQuery({
    ...branchesQuery,
    enabled: mayBrowse && (choosing || !!branchId),
  });
  const regions = mayChooseRegion && !regionQuery.isError ? (regionQuery.data ?? []) : [];
  const branches =
    mayBrowse && !branchQuery.isError
      ? (branchQuery.data ?? []).filter(
          (b) =>
            (me.scope === "company" || (me.regionId !== null && b.regionId === me.regionId)) &&
            (!regionId || String(b.regionId) === regionId),
        )
      : [];
  const branch = branches.find((b) => String(b.id) === branchId);
  const region = regions.find((r) => String(r.id) === regionId);
  const place = branchId
    ? (branch?.name ?? "الفرع المختار")
    : regionId
      ? (region?.name ??
        (String(me.regionId) === regionId ? me.regionName : null) ??
        "الإقليم المختار")
      : (me.regionName ?? "الشركة");
  return {
    place,
    branch,
    region,
    branches,
    regions,
    mayChooseRegion,
    mayBrowse,
    failed: (mayChooseRegion && regionQuery.isError) || (mayBrowse && branchQuery.isError),
  };
}

function LocationFields({
  filters,
  setFilters,
}: {
  filters: HomeFilters;
  setFilters: (next: Partial<HomeFilters>) => void;
}) {
  const { region, branch, regions, branches, mayChooseRegion, mayBrowse, failed } = useLocations(
    filters,
    true,
  );
  return (
    <>
      {mayChooseRegion && (
        <SelectField
          label="الإقليم"
          value={filters.regionId}
          onChange={(e) => setFilters({ regionId: e.target.value, branchId: "" })}
        >
          <option value="">كل الأقاليم</option>
          {filters.regionId && !region && <option value={filters.regionId}>الإقليم المختار</option>}
          <NamedOptions items={regions} />
        </SelectField>
      )}
      {mayBrowse && (
        <SelectField
          label="الفرع"
          value={filters.branchId}
          onChange={(e) => setFilters({ branchId: e.target.value })}
        >
          <option value="">{filters.regionId ? "كل فروع الإقليم" : "كل الفروع"}</option>
          {filters.branchId && !branch && <option value={filters.branchId}>الفرع المختار</option>}
          <NamedOptions items={branches} />
        </SelectField>
      )}
      {failed && <Notice tone="warn">تعذّر تحديث قائمة المواقع. أعد فتح التصفية للمحاولة.</Notice>}
    </>
  );
}

/** رئيسية من يرى أكثر من فرع. الفلتر يغير الصفحة كلها ويُحفظ في الرابط */
export function CompanyBoard() {
  const me = useMe();
  const [filters, setFilters] = useFilters("regionId", "branchId", "day");
  // لا نعرض أرقام الفرع السابق تحت عنوان الفرع الجديد أثناء انتقال المرشّح.
  const { place } = useLocations(filters);
  const today = isoDate();
  const isToday = !filters.day || filters.day === today;
  const date = new Date(`${filters.day || today}T12:00:00Z`);
  const validDay =
    isToday ||
    (filters.day < today &&
      Number.isFinite(date.getTime()) &&
      date.toISOString().slice(0, 10) === filters.day);
  const query = useQuery({ ...overviewQuery(filters), enabled: validDay });
  const offline = validDay && lostConnection(query.error);
  const data = validDay && (!query.isError || offline) ? query.data : undefined;
  const hasPlace = !!(filters.branchId || filters.regionId);
  const dateLabel = validDay ? formatDay(date) : "اختر تاريخاً صالحاً";
  return (
    <Page
      title={`أهلاً ${me.fullName.split(" ")[0]}`}
      description={dateLabel}
      {...(data && !offline && { download: { name: "overview", filters } })}
      actions={
        <FiltersButton
          title="أرقام أي مكان وأي يوم؟"
          empty="كل الفروع، اليوم"
          chosen={[
            hasPlace || me.scope === "region" ? place : "كل الفروع",
            isToday ? "اليوم" : dateLabel,
          ]}
        >
          <LocationFields filters={filters} setFilters={setFilters} />
          <DateField
            label="اليوم"
            max={today}
            value={validDay ? filters.day || today : ""}
            onChange={(event) =>
              setFilters({ day: event.target.value === today ? "" : event.target.value })
            }
          />
        </FiltersButton>
      }
      header={data && <StageStrip data={data} place={place} isToday={isToday} filters={filters} />}
    >
      {hasPlace && (
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-control bg-sand px-4 py-2 text-sm">
          <strong className="min-w-0 wrap-anywhere">{place}</strong>
          <div className="flex flex-wrap gap-2">
            {filters.regionId && filters.branchId && (
              <Button variant="secondary" onClick={() => setFilters({ branchId: "" })}>
                كل فروع الإقليم
              </Button>
            )}
            <Button variant="quiet" onClick={() => setFilters({ branchId: "", regionId: "" })}>
              إزالة تصفية المكان
            </Button>
          </div>
        </div>
      )}
      {!validDay ? (
        <Panel className="flex flex-wrap items-center justify-between gap-3 p-4">
          <p role="alert">التاريخ غير صالح أو لم يحن بعد. اختر اليوم أو يوماً سابقاً.</p>
          <Button onClick={() => setFilters({ day: "" })}>العودة إلى اليوم</Button>
        </Panel>
      ) : data ? (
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
                prefetch={false}
                href={`/${queryString({ branchId: filters.branchId, regionId: filters.regionId })}`}
                variant="secondary"
              >
                العودة إلى اليوم
              </ButtonLink>
            </div>
          )}
          {offline ? (
            <>
              <OfflineDecisions />
              <DayTable data={data} isToday={isToday} />
            </>
          ) : (
            <Board data={data} filters={filters} isToday={isToday} />
          )}
        </>
      ) : (
        <Panel>
          <ListState query={{ ...query, data: undefined }} empty={false} emptyText="" />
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
  const isNow = isToday && (!filters.regionId || !!filters.branchId);
  const me = useMe();
  const seesCash = can(me, "money.read") && isNow;
  // من يتابع ولا يقرر لا يُقال له إن شيئاً ينتظره
  const decides = isToday && !onlyReads(me);
  const showRegions =
    can(me, "branches.read") &&
    me.scope === "company" &&
    !filters.regionId &&
    !filters.branchId &&
    data.regions.length > 1;
  const partial = newSystemOnly(data.twoSystems);
  return (
    <>
      {partial && <Notice tone="neutral">{partial}.</Notice>}
      {isNow && !filters.branchId && <FirstBranch regions={data.regions} />}
      {decides && <Decisions key={JSON.stringify(filters)} data={data} filters={filters} />}
      {isNow && !filters.branchId && <HomeShortcuts />}
      <div className={clsx("grid gap-4.5", seesCash && "xl:grid-cols-2")}>
        {seesCash && <CashPanel branchId={filters.branchId} />}
        <DayTable data={data} isToday={isToday} />
      </div>
      {isNow && <SectionBoards data={data} branchId={filters.branchId} />}
      <div className={clsx("grid gap-4.5", showRegions && "xl:grid-cols-[1.7fr_1fr]")}>
        <WeekChart week={data.week} isToday={isToday} place={filters} />
        {showRegions && <RegionFigures regions={data.regions} day={filters.day} />}
      </div>
      {!filters.branchId && can(me, "branches.read") && (
        <NeedyBranches key={`${filters.regionId}:${filters.day}`} filters={filters} />
      )}
    </>
  );
}

function Decisions({ data, filters }: { data: Overview; filters: HomeFilters }) {
  const health = newHealth();
  const decisions = useDecisions(health, data, filters);
  const me = useMe();
  // المدقق يراها ليراجعها، ويقرر فيها غيره
  const reviews = onlyReads({ permissions: me.permissions.filter((one) => one !== "audit.read") });
  return (
    <Panel>
      <PanelTitle>{reviews ? "تنتظر قرار أصحابها" : "تحتاج قرارك"}</PanelTitle>
      <DecisionHealth health={health} />
      {(decisions.length > 0 || !incomplete(health)) && <DecisionWork items={decisions} />}
    </Panel>
  );
}
