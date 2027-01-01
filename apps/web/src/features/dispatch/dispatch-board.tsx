"use client";

import { can, type Dispatch, type DispatchArea, placeKey } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { ScanBarcode } from "lucide-react";
import { memo, useMemo, useState } from "react";
import { Page } from "@/components/page";
import {
  Button,
  ButtonLink,
  FilterDate,
  FormError,
  Headline,
  ListState,
  Panel,
  SearchInput,
  Toggle,
} from "@/components/ui";
import type { WorkBranch } from "@/components/with-branch";
import { api } from "@/lib/api";
import { useFilters } from "@/lib/filters";
import { formatNumber, isoDate } from "@/lib/format";
import { useMe, useSave } from "@/lib/queries";
import { worksAt } from "@/lib/work";
import { dispatchQuery, workRulesQuery } from "@/lib/work-queries";
import { BoardCards } from "./board-cards";
import { dayName, defaultDay } from "./dispatch-day";
import { hasRoom } from "./room-text";
import { StartPickDialog } from "./start-pick-dialog";
import { UnknownArea } from "./unplanned";

/** ما له مندوب يعرف منطقته يوزعه النظام، والباقي يقرره المشرف */
const isSuggestible = ({ unplanned, candidates }: DispatchArea): boolean =>
  unplanned > 0 && candidates.some((one) => one.knowsArea && hasRoom(one));

/** ما في المخزن حسب منطقته: ما لا يعرفه أحد أولاً، ثم بطاقة لكل منطقة ومن يأخذها */
export function DispatchBoard({ branch }: { branch: WorkBranch }) {
  const { id, name, back } = branch;
  const me = useMe();
  const mayPlan = worksAt(me, id, "couriers.supervise");
  const [filters, setFilters] = useFilters("branchId", "day");
  const requested = filters.day;
  const invalidDay =
    !!requested &&
    (!/^\d{4}-\d{2}-\d{2}$/.test(requested) ||
      !Number.isFinite(Date.parse(requested)) ||
      new Date(requested).toISOString().slice(0, 10) !== requested);
  const automatic = !filters.day && can(me, "branches.read");
  const rules = useQuery({ ...workRulesQuery(id), enabled: automatic, retry: false });
  const calendar =
    automatic && rules.isSuccess && !rules.isPlaceholderData ? rules.data : undefined;
  const day = (!invalidDay && requested) || (calendar ? defaultDay(calendar) : isoDate());
  if ((invalidDay || !requested) && !calendar) {
    return (
      <Page title="التوزيع" description={name} {...(back && { back })}>
        <Panel className="max-w-xl space-y-3 p-5">
          {automatic && <ListState query={rules} empty emptyText="" />}
          {(!automatic || rules.isError) && (
            <>
              <p>
                {invalidDay
                  ? "التاريخ في الرابط غير صالح. اختر يوم التوزيع."
                  : "اختر يوم التوزيع يدوياً. تقويم أيام العمل غير متاح."}
              </p>
              <FilterDate
                label="يوم التوزيع"
                min={isoDate()}
                value=""
                onChange={(event) => setFilters({ day: event.target.value })}
              />
            </>
          )}
        </Panel>
      </Page>
    );
  }
  return (
    <DailyBoard
      key={`${id}:${day}:${mayPlan}`}
      branch={branch}
      day={day}
      mayPlan={mayPlan && day >= isoDate()}
      onDay={(day) => setFilters({ day })}
    />
  );
}

const keyOf = (text: string) => placeKey(text.toLowerCase().replace(/[ـً-ٰٟ]/g, ""));
const views = [
  { id: "all", title: "الكل", matches: () => true },
  { id: "waiting", title: "بلا مندوب", matches: (area: DispatchArea) => area.unplanned > 0 },
  {
    id: "manual",
    title: "تحتاج قراراً",
    matches: (area: DispatchArea) => area.unplanned > 0 && !isSuggestible(area),
  },
  {
    id: "cash",
    title: "تجاوز حد النقد",
    matches: (area: DispatchArea) => area.planned.some((one) => one.overCash),
  },
] as const;

function DailyBoard({
  branch: { id, name, back },
  day,
  mayPlan,
  onDay,
}: {
  branch: WorkBranch;
  day: string;
  mayPlan: boolean;
  onDay: (day: string) => void;
}) {
  const query = useQuery({ ...dispatchQuery(id, day), retry: false });
  const data =
    query.isSuccess && !query.isPlaceholderData && !query.isPaused && !query.failureCount
      ? query.data
      : undefined;
  const suggest = useSave(() =>
    api("/dispatch/suggest", { method: "POST", body: { branchId: id, day } }),
  );
  // يحتفظ React Query بمرجع البيانات إن لم تتغير. تغيّر التوزيع يُنهي أي اختيار سابق.
  const [snapshot, setSnapshot] = useState({ data, revision: 0 });
  const [isPicking, setPicking] = useState(false);
  if (snapshot.data !== data) {
    setSnapshot({ data, revision: snapshot.revision + 1 });
    setPicking(false);
  }
  const [text, setText] = useState("");
  const [view, setView] = useState<(typeof views)[number]>(views[0]);
  const term = keyOf(text);
  const filtered = !!term || view.id !== "all";
  const place = mayPlan && !suggest.isPending ? { branchId: id, day } : undefined;
  const { index, loads, canSuggest } = useMemo(() => {
    const areas = (data?.areas ?? []).toSorted(
      (a, b) => Number(b.unplanned > 0) - Number(a.unplanned > 0) || b.count - a.count,
    );
    return {
      loads: loadsOf(areas),
      canSuggest: areas.some(isSuggestible),
      index: areas.map((area) => ({
        area,
        key: keyOf(
          [
            area.areaName,
            ...area.planned.map((one) => one.courierName),
            area.unplanned ? area.candidates[0]?.courierName : "",
          ].join(" "),
        ),
      })),
    };
  }, [data]);
  const list = useMemo(
    () => index.filter((row) => !term || row.key.includes(term)).map((row) => row.area),
    [index, term],
  );
  const selected = list.filter(view.matches);
  const unknown = !filtered ? selected.find(views[2].matches) : undefined;
  const cards = selected.filter((area) => area !== unknown || area.planned.length > 0);
  // «بلا مندوب 0» خبر يُنتظر. وما عداه إذا كان صفراً لا يفتح شيئاً
  const shownViews = views.filter(
    (option) =>
      option === view || option.id === "waiting" || index.some(({ area }) => option.matches(area)),
  );
  const clear = () => {
    setText("");
    setView(views[0]);
  };
  return (
    <Page
      title={`توزيع ${dayName(day)}`}
      description={name}
      {...(back && { back })}
      download={{ name: "dispatch", filters: { branchId: id, day } }}
      actions={
        <>
          {mayPlan && canSuggest && !filtered && (
            <Button
              variant="gold"
              busy={suggest.isPending}
              onClick={() => suggest.mutate(undefined)}
              className="max-sm:w-full"
            >
              وزّعها حسب المناطق
            </Button>
          )}
          {mayPlan && data && (
            <Button variant="secondary" disabled={!place} onClick={() => setPicking(true)}>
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
          <div className="max-sm:w-full">
            <FilterDate
              label="يوم التوزيع"
              min={isoDate()}
              value={day}
              onChange={(event) => onDay(event.target.value)}
            />
          </div>
        </>
      }
      header={data && <Totals board={data} />}
    >
      <FormError error={suggest.error} />
      {day < isoDate() && (
        <p role="status">يوم سابق للقراءة فقط. اختر اليوم أو يوماً قادماً للإسناد.</p>
      )}
      {data && (index.length > 1 || filtered) && (
        <div className="grid min-w-0 gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <SearchInput label="اسم المنطقة أو المندوب" value={text} onChange={setText} />
            <fieldset aria-label="حالة مناطق التوزيع" className="flex min-w-0 flex-wrap gap-1">
              {shownViews.map((option) => (
                <Toggle key={option.id} pressed={view === option} onChange={() => setView(option)}>
                  {option.title} {formatNumber(list.filter(option.matches).length)}
                </Toggle>
              ))}
            </fieldset>
          </div>
          {filtered && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted">
              <p role="status">
                {selected.length
                  ? `المناطق: ${formatNumber(selected.length)} · شحنات بلا مندوب: ${formatNumber(selected.reduce((sum, area) => sum + area.unplanned, 0))}`
                  : "لا منطقة بهذا الاختيار."}
              </p>
              <Button variant="quiet" onClick={clear}>
                مسح التصفية
              </Button>
            </div>
          )}
          {filtered && mayPlan && canSuggest && (
            <p className="text-sm text-muted">
              التوزيع التلقائي يشمل كل المناطق. امسح التصفية لإتاحته.
            </p>
          )}
        </div>
      )}
      {unknown && <UnknownArea key={snapshot.revision} area={unknown} place={place} />}
      {cards.length > 0 && (
        <BoardCards
          key={`${view.id}:${term}`}
          revision={snapshot.revision}
          cards={cards}
          place={place}
          loads={loads}
        />
      )}
      {query.isPaused && <p role="status">بانتظار الاتصال لتحديث التوزيع.</p>}
      {(!data || data.total === 0) && (
        <Panel>
          <ListState
            query={{ error: query.error, refetch: query.refetch, isPending: query.isPending }}
            empty={data?.total === 0}
            emptyText="لا توجد في المخزن شحنة تنتظر التوزيع."
          />
        </Panel>
      )}
      {data && isPicking && place && (
        <StartPickDialog place={place} onClose={() => setPicking(false)} />
      )}
    </Page>
  );
}

const Totals = memo(function Totals({ board: { total, unplanned, areas } }: { board: Dispatch }) {
  const couriers = new Set(areas.flatMap(({ planned }) => planned.map((one) => one.courierId)));
  return (
    <Headline
      value={formatNumber(total)}
      label="شحنة للتوزيع"
      figures={[
        { label: "موزعة", value: formatNumber(total - unplanned) },
        { label: "بلا مندوب", value: formatNumber(unplanned), isAlert: unplanned > 0 },
        { label: "مندوبون لهم شحنات", value: formatNumber(couriers.size) },
      ]}
    />
  );
});

/** حمولة كل مندوب في اليوم: ما وُزع عليه في كل المناطق وما بقي له من مكان */
function loadsOf(areas: DispatchArea[]): Map<string, number> {
  const loads = new Map<string, number>();
  const rooms = new Map<string, number>();
  for (const area of areas) for (const one of area.candidates) rooms.set(one.courierId, one.room);
  for (const area of areas)
    for (const { courierId, count } of area.planned) {
      loads.set(courierId, (loads.get(courierId) ?? rooms.get(courierId) ?? 0) + count);
    }
  return loads;
}
