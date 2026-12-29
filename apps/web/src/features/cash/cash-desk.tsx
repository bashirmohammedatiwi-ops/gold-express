"use client";

import {
  type CashClosing,
  type CountInput,
  can,
  DESK_STATE_LABELS,
  type DeskRow,
  type DeskState,
} from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { Page } from "@/components/page";
import {
  Button,
  ButtonLink,
  type DotTone,
  ListState,
  Panel,
  Pick,
  Picks,
  SearchInput,
  WorkColumns,
  WorkPanel,
} from "@/components/ui";
import type { WorkBranch } from "@/components/with-branch";
import { underText } from "@/features/couriers/main-courier";
import { api } from "@/lib/api";
import { useFilters } from "@/lib/filters";
import { formatMoment, formatNumber } from "@/lib/format";
import { closingQuery, deskQuery } from "@/lib/money-queries";
import { worksAtCashDesk } from "@/lib/nav";
import { useMe, useSave } from "@/lib/queries";
import { useChosen } from "@/lib/use-chosen";
import { worksAt } from "@/lib/work";
import { AccountantTasks } from "./accountant-tasks";
import { ClosingResult } from "./closing-result";
import { CountPanel } from "./note-counter";

const DOTS: Record<DeskState, DotTone> = {
  counted: "bad",
  waiting: "warn",
  out: "none",
  closed: "good",
};
const isReady = ({ state }: DeskRow) => state === "counted" || state === "waiting";

/** نقد المندوبين اليوم: الأول في القائمة مفتوح، وبعد استلام نقده يُفتح التالي بضغطة */
export function CashDesk({ branch: { id: branchId, name, back } }: { branch: WorkBranch }) {
  const me = useMe();
  const query = useQuery(deskQuery(branchId));
  const [{ courierId }, setFilters] = useFilters("courierId", "branchId");
  const rows = query.data ?? [];
  const has = (id: string) => rows.some((other) => other.courierId === id);
  // ما كُتب من العدّ يضيع إذا فُتح غيره
  const chosen = useChosen({
    asked: has(courierId) ? courierId : undefined,
    list: String(branchId),
    first: (rows.find(isReady) ?? rows[0])?.courierId,
    isGone: (id) => !has(id),
  });
  const row = rows.find((other) => other.courierId === chosen);
  const next = rows.find((other) => isReady(other) && other.courierId !== row?.courierId);
  const closed = rows.filter(({ state }) => state === "closed").length;
  const open = (id: string) => setFilters({ courierId: id });
  return (
    <Page
      title="استلام نقد المندوبين"
      description={
        rows.length > 0
          ? `${name}، استُلم نقد ${formatNumber(closed)} من ${formatNumber(rows.length)}`
          : name
      }
      {...(back && { back })}
      download={{ name: "cash-desk", filters: { branchId } }}
    >
      {worksAtCashDesk(me) && me.branchId === branchId && <AccountantTasks branchId={branchId} />}
      {row ? (
        <WorkColumns
          current={row.courierName}
          list={<CourierQueue key={branchId} rows={rows} current={row} open={open} />}
        >
          <h2 className="text-xl max-lg:sr-only">{row.courierName}</h2>
          <DeskWork
            key={`${row.courierId}-${row.closingId ?? row.state}`}
            row={row}
            branchId={branchId}
            onCounted={() => open(row.courierId)}
            next={
              next && (
                <Button size="main" variant="gold" onClick={() => open(next.courierId)}>
                  افتح {next.courierName}
                </Button>
              )
            }
          />
        </WorkColumns>
      ) : (
        <Panel>
          <ListState query={query} empty emptyText="لا مندوب عليه نقد اليوم." />
        </Panel>
      )}
    </Page>
  );
}

/** البحث يغيّر قائمة الاختيار وحدها، ويبقى العد المفتوح كما هو حتى يطلب المحاسب غيره. */
function CourierQueue({
  rows,
  current,
  open,
}: {
  rows: DeskRow[];
  current: DeskRow;
  open: (id: string) => void;
}) {
  const [name, setName] = useState("");
  const [filter, setFilter] = useState<"all" | "ready" | DeskState>("all");
  const waiting = rows.filter(isReady);
  const term = name.trim().toLowerCase();
  const options = [
    ["all", "الكل", rows],
    ["ready", "بانتظار إجراء", waiting],
    ["counted", "فروقات", rows.filter((row) => row.state === "counted")],
    ["waiting", "ينتظر العدّ", rows.filter((row) => row.state === "waiting")],
    ["out", "لم ينتهِ يومه", rows.filter((row) => row.state === "out")],
    ["closed", "تم الاستلام", rows.filter((row) => row.state === "closed")],
  ] as const;
  const selected = options.find(([key]) => key === filter)?.[2] ?? rows;
  const shown = selected.filter(({ courierName, mainName }) =>
    [courierName, mainName].some((text) => text?.toLowerCase().includes(term)),
  );
  return (
    <Panel>
      <div className="grid grid-cols-1 gap-3 border-b border-line p-3">
        <SearchInput label="اسم المندوب أو مندوبه الرئيسي" value={name} onChange={setName} />
        <fieldset
          aria-label="حالة استلام النقد"
          className="grid min-w-0 grid-cols-2 gap-1 rounded-control bg-sand p-1"
        >
          {options.map(([key, label, items]) => (
            <button
              type="button"
              key={key}
              aria-pressed={filter === key}
              onClick={() => setFilter(key)}
              className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-field text-xs font-bold text-muted aria-pressed:bg-panel aria-pressed:text-link aria-pressed:shadow-sm"
            >
              {label}
              <span className="tabular-nums">{formatNumber(items.length)}</span>
            </button>
          ))}
        </fieldset>
      </div>
      {shown.length ? (
        <Picks label="المندوبون">
          {shown.map((other) => (
            <Pick
              key={other.courierId}
              tone={DOTS[other.state]}
              title={other.courierName}
              detail={underText(other.mainName)}
              aside={DESK_STATE_LABELS[other.state]}
              chosen={other === current}
              onPick={() => open(other.courierId)}
            />
          ))}
        </Picks>
      ) : (
        <div className="grid gap-3 p-5">
          <p className="text-sm text-muted">لا مندوب يطابق الاختيار.</p>
          <Button
            variant="quiet"
            onClick={() => {
              setName("");
              setFilter("all");
            }}
          >
            إعادة ضبط القائمة
          </Button>
        </div>
      )}
    </Panel>
  );
}

function DeskWork({
  row,
  branchId,
  onCounted,
  next,
}: {
  row: DeskRow;
  branchId: number;
  onCounted: () => void;
  next: ReactNode;
}) {
  const me = useMe();
  const { state, closingId, courierId } = row;
  if (state === "out") return <StillOut row={row} />;
  if (closingId !== null) return <ClosingWork id={closingId} next={next} />;
  if (!worksAt(me, branchId, "cash.receive")) {
    return <WorkPanel>ينتظر المحاسب ليعدّ نقده. لا يظهر مبلغه قبل العدّ.</WorkPanel>;
  }
  return <FirstCount courierId={courierId} onCounted={onCounted} />;
}

/** يومه مفتوح، أو يوم من تحته: نقدهما يُعدّ معاً */
function StillOut({ row: { courierId, courierName, mainName, waitsFor } }: { row: DeskRow }) {
  const me = useMe();
  return (
    <WorkPanel
      actions={
        can(me, "couriers.witness") && (
          <ButtonLink size="main" href={`/couriers/${waitsFor?.courierId ?? courierId}`}>
            {waitsFor ? `افتح يوم ${waitsFor.courierName}` : "افتح يومه"}
          </ButtonLink>
        )
      }
    >
      <b className="text-lg">
        {waitsFor ? `${waitsFor.courierName} تحته ولم ينتهِ يومه` : "شحناته لم تُؤكد بعد"}
      </b>
      <p>
        {waitsFor && `نقدهما على ${courierName}، ويُعدّ معاً بعد أن يؤكد المخزن شحناتهما.`}
        {mainName && `يعمل تحت ${mainName}، فنقده يُعدّ معه بعد أن يؤكد المخزن شحناته.`}
        {!waitsFor && !mainName && "يؤكد المخزن ما عاد وما بقي معه أولاً، ثم تعدّ نقده."}
      </p>
    </WorkPanel>
  );
}

/** القائمة تعرف نتيجة العدّ بعده، فيبقى المندوب نفسه مفتوحاً */
function FirstCount({ courierId, onCounted }: { courierId: string; onCounted: () => void }) {
  const count = useSave((input: CountInput) =>
    api<CashClosing>(`/couriers/${courierId}/cash-counts`, { method: "POST", body: input }),
  );
  return (
    <CountPanel
      save={{ ...count, mutate: (input) => count.mutate(input, { onSuccess: onCounted }) }}
    />
  );
}

/** إقفال واحد: نتيجته، ومن هنا يُعدّ ثانية ما دام مفتوحاً */
export function ClosingWork({ id, next }: { id: number; next?: ReactNode }) {
  const me = useMe();
  const query = useQuery(closingQuery(id));
  const [again, setAgain] = useState(false);
  const closing = query.data;
  const recount = useSave((input: CountInput) =>
    api(
      closing && can(me, "cash.receive")
        ? `/couriers/${closing.courierId}/cash-counts`
        : `/cash-closings/${id}/counts`,
      { method: "POST", body: input },
    ),
  );
  if (!closing) {
    return (
      <Panel>
        <ListState query={query} empty={false} emptyText="" />
      </Panel>
    );
  }
  if (!again || closing.closedAt) {
    return <ClosingResult closing={closing} onRecount={() => setAgain(true)} next={next} />;
  }
  return (
    <CountPanel
      save={{
        ...recount,
        mutate: (input) => recount.mutate(input, { onSuccess: () => setAgain(false) }),
      }}
      onCancel={() => setAgain(false)}
    >
      <p className="font-semibold">أعد العدّ أمام {closing.courierName}</p>
      <p className="text-muted">
        العدّ السابق {formatNumber(closing.counted)} محفوظ، ويراه المدير. بدأ العدّ{" "}
        {formatMoment(closing.startedAt)}
      </p>
    </CountPanel>
  );
}
