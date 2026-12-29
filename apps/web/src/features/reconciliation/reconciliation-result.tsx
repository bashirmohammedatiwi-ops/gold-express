"use client";

import {
  RECONCILE_VIEWS,
  type ReconcileOutcome,
  type ReconcileReason,
  type ReconcileRow,
  type ReconcileStep,
  type ReconcileView,
  type ReconciliationFile,
  SIDE_STATES,
} from "@dahab/shared";
import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import clsx from "clsx";
import Link from "next/link";
import type { ReactNode } from "react";
import {
  Badge,
  FilterSelect,
  Headline,
  ListState,
  LoadMore,
  Panel,
  PanelTitle,
  SearchInput,
  Strip,
  Table,
  Toggle,
  type Tone,
  textLink,
} from "@/components/ui";
import { useFilters, useSearchText } from "@/lib/filters";
import { formatNumber } from "@/lib/format";
import { type ReconcileSide, rowsOf } from "./side";

const VIEWS = Object.keys(RECONCILE_VIEWS) as ReconcileView[];
const viewNamed = (name: string): ReconcileView => VIEWS.find((view) => view === name) ?? "waiting";
/** ما في الشاشة الآن، فيخرج في الملف كما هو */
export function useResultFilters() {
  const [filters, setFilters] = useFilters("view", "reason", "q");
  return { ...filters, view: viewNamed(filters.view), setFilters };
}

/** الرقم الذي يقود الشاشة: كم فرقاً بقي. وكل عدد يفتح أسطره */
export function ResultHeadline({ one, side }: { one: ReconciliationFile; side: ReconcileSide }) {
  const { outcomes } = side.words;
  const at = `${side.screens}/${one.id}`;
  return (
    <div className="pb-4.5">
      <Headline
        value={formatNumber(one.waiting)}
        label={one.waiting > 0 ? "تنتظر المتابعة" : "لا فرق ينتظر"}
        figures={[
          {
            ...{ label: outcomes.matched, value: formatNumber(one.matched) },
            href: `${at}?view=matched`,
          },
          {
            ...{ label: outcomes.different, value: formatNumber(one.different) },
            href: `${at}?view=different`,
          },
          {
            ...{ label: outcomes.missing_here, value: formatNumber(one.missingHere) },
            href: `${at}?view=missing_here`,
          },
          {
            ...{ label: outcomes.missing_there, value: formatNumber(one.missingThere) },
            href: `${at}?view=missing_there`,
          },
        ]}
      />
    </div>
  );
}

/** المجموع عند كل طرف. كشف بلا عمود أجرة لا يُقارن مجموعها */
export function Totals({ one, side }: { one: ReconciliationFile; side: ReconcileSide }) {
  const lines = [
    ["المقبوض", one.ours.cash, one.theirs.cash],
    ["الأجرة", one.ours.fee, one.theirs.fee],
  ] as const;
  const shown = lines.filter(([, , theirs]) => theirs > 0);
  if (shown.length === 0) return null;
  return (
    <Panel>
      <PanelTitle>المجموع</PanelTitle>
      <Table head={["", "عندنا", side.words.there, "الفرق"]}>
        {shown.map(([label, ours, theirs]) => (
          <tr key={label}>
            <td className="font-semibold">{label}</td>
            <td className="tabular-nums">{formatNumber(ours)}</td>
            <td className="tabular-nums">{formatNumber(theirs)}</td>
            <td data-beside className="font-semibold tabular-nums">
              {ours === theirs ? "لا فرق" : formatNumber(Math.abs(ours - theirs))}
            </td>
          </tr>
        ))}
      </Table>
    </Panel>
  );
}

const OUTCOME_TONES: Record<ReconcileOutcome, Tone> = {
  ...{ matched: "good", different: "warn", missing_here: "bad", missing_there: "bad" },
};
const STEP_TONES: Record<ReconcileStep, Tone> = {
  ...{ open: "neutral", asked: "brand", answered: "warn", ours: "good", theirs: "good" },
};

/** الأسطر بفلاترها. action زر من يعمل عليها، ولكل جهة زرها */
export function ResultRows({
  one,
  side,
  action,
}: {
  one: ReconciliationFile;
  side: ReconcileSide;
  action: (row: ReconcileRow) => ReactNode;
}) {
  const { view, reason, q, setFilters } = useResultFilters();
  const { text, setText, settled } = useSearchText(q);
  const query = useInfiniteQuery({
    ...rowsOf(side, one.id, { view: settled ? "all" : view, reason, search: settled }),
    placeholderData: keepPreviousData,
  });
  const rows = query.data?.pages.flatMap((page) => page.items) ?? [];
  const { words } = side;
  const labels: Record<ReconcileView, string> = {
    ...{ waiting: "تنتظر المتابعة", all: "الكل", ...words.outcomes },
  };
  return (
    <>
      <div className="flex flex-wrap items-center gap-2.5">
        <Strip>
          {VIEWS.map((name) => (
            <Toggle
              key={name}
              pressed={view === name && !settled}
              onChange={() => {
                setText("");
                setFilters({ view: name, reason: "", q: "" });
              }}
            >
              {labels[name]}
            </Toggle>
          ))}
        </Strip>
        {(view === "waiting" || reason) && one.reasons.length > 1 && (
          <FilterSelect
            label="السبب"
            value={reason}
            onChange={(event) => setFilters({ reason: event.target.value })}
            className="sm:w-72!"
          >
            <option value="">كل الأسباب</option>
            {one.reasons.map((each) => (
              <option key={each.reason} value={each.reason}>
                {words.why(each.reason)} ({formatNumber(each.rows)})
              </option>
            ))}
          </FilterSelect>
        )}
        <SearchInput label="رقم الشحنة" value={text} onChange={setText} />
      </div>
      <Panel>
        {rows.length > 0 && (
          <Table head={["الشحنة", "السبب", "عندنا", words.there, "المتابعة", ""]}>
            {rows.map((row) => (
              <tr key={row.id}>
                <td>
                  <ShipmentNumber row={row} />
                </td>
                <td className="max-md:basis-full md:max-w-72">
                  <Why row={row} side={side} />
                </td>
                <td>
                  <Said
                    state={row.ours && SIDE_STATES[row.ours.state]}
                    cash={row.ours?.cash ?? null}
                    fee={row.ours?.fee ?? null}
                    differs={row.differs}
                  />
                </td>
                <td>
                  <Said
                    state={row.theirs?.state ?? null}
                    cash={row.theirs?.cash ?? null}
                    fee={row.theirs?.fee ?? null}
                    differs={row.differs}
                  />
                </td>
                <td className="max-md:basis-full md:max-w-72">
                  <Followed row={row} side={side} />
                </td>
                <td className="text-end empty:hidden md:empty:table-cell">
                  {row.outcome !== "matched" && action(row)}
                </td>
              </tr>
            ))}
          </Table>
        )}
        <ListState query={query} empty={rows.length === 0} emptyText={emptyText(view, settled)} />
        <LoadMore query={query} />
      </Panel>
    </>
  );
}

const emptyText = (view: ReconcileView, search: string): string => {
  if (search) return "لا شحنة بهذا الرقم في هذه المطابقة.";
  return view === "waiting" ? "لا فرق ينتظر. كل ما اختلف عُرف صحيحه." : "لا شيء هنا.";
};

/** الشركة لا تفتح إلا ما سلّمناه لها، وموظفنا يفتح كل ما عندنا */
const ShipmentNumber = ({
  row: { number, theirNumber, line, isOurs, ours },
}: {
  row: ReconcileRow;
}) => (
  <>
    {isOurs && ours ? (
      <Link href={`/shipments/${number}`} className={textLink}>
        <bdi>{number}</bdi>
      </Link>
    ) : (
      <b>
        <bdi>{number}</bdi>
      </b>
    )}
    <span className="block text-xs text-muted">
      {[theirNumber && theirNumber !== number && theirNumber, line !== null && `السطر ${line}`]
        .filter(Boolean)
        .join("، ")}
    </span>
  </>
);

function Why({ row: { outcome, reasons }, side }: { row: ReconcileRow; side: ReconcileSide }) {
  const { words, advice } = side;
  const first: ReconcileReason | undefined = reasons[0];
  return (
    <>
      <Badge tone={OUTCOME_TONES[outcome]}>{words.outcomes[outcome]}</Badge>
      {reasons.map((reason) => (
        <span key={reason} className="block pt-1 font-semibold">
          {words.why(reason)}
        </span>
      ))}
      {first && advice && <span className="block text-xs text-muted">{advice(first)}</span>}
    </>
  );
}

function Said({
  state,
  cash,
  fee,
  differs,
}: {
  state: string | null;
  cash: number | null;
  fee: number | null;
  differs: ReconcileRow["differs"];
}) {
  if (state === null && cash === null && fee === null) {
    return <span className="text-muted">ليست هنا</span>;
  }
  const tone = (field: ReconcileRow["differs"][number]) =>
    clsx("block", differs.includes(field) && "font-bold text-bad");
  return (
    <span className="tabular-nums">
      {state !== null && <span className={tone("state")}>{state}</span>}
      {cash !== null && <span className={tone("amount")}>{formatNumber(cash)}</span>}
      {fee !== null && (
        <span className={clsx(tone("fee"), "text-xs")}>أجرتها {formatNumber(fee)}</span>
      )}
    </span>
  );
}

/** أين وصل الفرق، وما كُتب عنه من الطرفين */
function Followed({ row, side: { words } }: { row: ReconcileRow; side: ReconcileSide }) {
  const { outcome, step, note, noteByName, answer, answerByName } = row;
  if (outcome === "matched") return null;
  const signed = (text: string, by: string | null) => (by ? `${text} (${by})` : text);
  return (
    <>
      <Badge tone={STEP_TONES[step]}>{words.steps[step]}</Badge>
      {note && <span className="block pt-1 text-sm">{signed(note, noteByName)}</span>}
      {answer && (
        <span className="block pt-1 text-sm">
          <b>الجواب: </b>
          {signed(answer, answerByName)}
        </span>
      )}
    </>
  );
}
