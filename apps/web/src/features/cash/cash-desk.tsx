"use client";

import { can, DESK_STATE_LABELS, type DeskRow, type DeskState } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { Page } from "@/components/page";
import {
  Button,
  ButtonLink,
  type DotTone,
  ListState,
  Notice,
  Panel,
  Pick,
  Picks,
  SearchInput,
  WorkColumns,
  WorkPanel,
} from "@/components/ui";
import type { WorkBranch } from "@/components/with-branch";
import { underText } from "@/features/couriers/main-courier";
import { WaitingTransfers } from "@/features/transfers/waiting-transfers";
import { useFilters } from "@/lib/filters";
import { formatMoment, formatNumber } from "@/lib/format";
import { closingQuery, deskQuery } from "@/lib/money-queries";
import { seesDesk, useMoneyReader } from "@/lib/money-reader";
import { worksAtCashDesk } from "@/lib/nav";
import { useMe } from "@/lib/queries";
import { useChosen } from "@/lib/use-chosen";
import { worksAt } from "@/lib/work";
import { AccountantTasks } from "./accountant-tasks";
import { ClosingResult } from "./closing-result";
import { CountPanel } from "./note-counter";
import { reviewed, useCourierCount } from "./use-courier-count";

const DOTS: Record<DeskState, DotTone> = {
  counted: "bad",
  waiting: "warn",
  out: "none",
  closed: "good",
};
const isReady = ({ state }: DeskRow) => state === "counted" || state === "waiting";

/** نقد المندوبين اليوم: الأول في القائمة مفتوح، وبعد استلام نقده يُفتح التالي بضغطة */
export function CashDesk({ branch: { id: branchId, name, back } }: { branch: WorkBranch }) {
  const reader = useMoneyReader();
  const { me, scope } = reader;
  const allowed = !!scope && seesDesk(me);
  const query = useQuery({ ...deskQuery(branchId, reader), enabled: allowed });
  const [{ courierId }, setFilters] = useFilters("courierId", "branchId");
  const rows = allowed && query.isSuccess ? query.data : [];

  // ما كُتب من العدّ يضيع إذا فُتح غيره
  const chosen = useChosen({
    asked: courierId || undefined,
    list: JSON.stringify([scope, branchId]),
    first: (rows.find(isReady) ?? rows[0])?.courierId,
  });
  const row = rows.find((other) => other.courierId === chosen);
  const next = rows.find((other) => isReady(other) && other.courierId !== row?.courierId);
  const closed = rows.filter(({ state }) => state === "closed").length;
  const open = (id: string) => setFilters({ courierId: id });
  if (!allowed)
    return (
      <Page title="حسابات المندوبين">
        <p role="alert">تعذّر التحقق من صلاحية استلام النقد.</p>
      </Page>
    );
  return (
    <Page
      title="حسابات المندوبين"
      description={
        rows.length > 0
          ? `${name}، استُلم نقد ${formatNumber(closed)} من ${formatNumber(rows.length)}`
          : name
      }
      {...(back && { back })}
      download={
        query.isSuccess && (!courierId || row)
          ? { name: "cash-desk", filters: { branchId } }
          : undefined
      }
    >
      {query.isSuccess && worksAtCashDesk(me) && me.branchId === branchId && (
        <AccountantTasks branchId={branchId} />
      )}
      {/* نقد يُسلَّم له أو يُطلب منه أن يشهد عليه: يراه حيث يعمل، فلا ينتظر من يخبره */}
      <WaitingTransfers branchId={branchId} />
      {row ? (
        <WorkColumns
          current={row.courierName}
          list={<CourierQueue key={scope} rows={rows} current={row} open={open} />}
        >
          <h2 className="text-xl max-lg:sr-only">{row.courierName}</h2>
          <DeskWork
            key={`${scope}-${row.courierId}-${row.closingId ?? row.state}`}
            row={row}
            branchId={branchId}
            onCounted={() => open(row.courierId)}
            next={
              next && (
                <Button data-opens size="main" variant="gold" onClick={() => open(next.courierId)}>
                  افتح {next.courierName}
                </Button>
              )
            }
          />
        </WorkColumns>
      ) : (
        <Panel>
          {query.isSuccess && (courierId || (chosen && rows.length)) ? (
            <Notice tone="warn">
              <p role="alert">المندوب غير متاح في هذه القائمة. راجع الفرع واسم المندوب قبل العدّ.</p>
              <Button
                variant="secondary"
                onClick={() => open(courierId ? "" : (rows[0]?.courierId ?? ""))}
              >
                عرض قائمة المندوبين
              </Button>
            </Notice>
          ) : (
            <ListState
              query={{ ...query, data: undefined }}
              empty
              emptyText="لا مندوب عليه نقد اليوم."
            />
          )}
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
  const [limit, setLimit] = useState(30);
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
        <SearchInput
          label="اسم المندوب أو مندوبه الرئيسي"
          value={name}
          onChange={(text) => {
            setName(text);
            setLimit(30);
          }}
        />
        <fieldset
          aria-label="حالة استلام النقد"
          className="grid min-w-0 grid-cols-2 gap-1 rounded-control bg-sand p-1"
        >
          {options.map(([key, label, items]) => (
            <button
              type="button"
              key={key}
              aria-pressed={filter === key}
              onClick={() => {
                setFilter(key);
                setLimit(30);
              }}
              className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-field text-xs font-bold text-muted aria-pressed:bg-panel aria-pressed:text-link aria-pressed:shadow-sm"
            >
              {label}
              <span className="tabular-nums">{formatNumber(items.length)}</span>
            </button>
          ))}
        </fieldset>
      </div>
      {!shown.includes(current) && (
        <p
          role="status"
          className="mx-3 mt-3 rounded-control bg-brand-tint p-3 text-sm wrap-anywhere text-link"
        >
          المندوب المفتوح <b>{current.courierName}</b> خارج نتائج البحث. يبقى العدّ باسمه حتى تختار
          غيره.
        </p>
      )}
      {shown.length ? (
        <>
          <Picks label="المندوبون">
            {shown.slice(0, limit).map((other) => (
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
          {shown.length > limit && (
            <div className="flex items-center justify-between gap-2 border-t border-line p-3 text-sm">
              <span aria-live="polite">
                {formatNumber(limit)} من {formatNumber(shown.length)}
              </span>
              <Button variant="quiet" onClick={() => setLimit(limit + 30)}>
                عرض المزيد
              </Button>
            </div>
          )}
        </>
      ) : (
        <div className="grid gap-3 p-5">
          <p className="text-sm text-muted">لا مندوب يطابق الاختيار.</p>
          <Button
            variant="quiet"
            onClick={() => {
              setName("");
              setFilter("all");
              setLimit(30);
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
  const count = useCourierCount(`/couriers/${courierId}/cash-counts`, null);
  return (
    <CountPanel
      save={{ ...count, mutate: (input) => count.mutate(input, { onSuccess: onCounted }) }}
    />
  );
}

/** إقفال واحد: نتيجته، ومن هنا يُعدّ ثانية ما دام مفتوحاً */
export function ClosingWork({ id, next }: { id: number; next?: ReactNode }) {
  const reader = useMoneyReader();
  const query = useQuery(closingQuery(id, reader));
  const [again, setAgain] = useState<ReturnType<typeof reviewed>>();
  const closing = query.isSuccess ? query.data : undefined;
  const recount = useCourierCount(
    closing && can(reader.me, "cash.receive") && reader.me.scope !== "company"
      ? `/couriers/${closing.courierId}/cash-counts`
      : `/cash-closings/${id}/counts`,
    again,
  );
  if (!closing) {
    return (
      <Panel>
        <ListState query={{ ...query, data: undefined }} empty={false} emptyText="" />
      </Panel>
    );
  }
  if (
    !again ||
    closing.closedAt ||
    !closing.canRecount ||
    again.id !== id ||
    again.counts !== closing.counts.length ||
    again.answer !== closing.answer
  ) {
    return (
      <ClosingResult closing={closing} onRecount={() => setAgain(reviewed(closing))} next={next} />
    );
  }
  return (
    <CountPanel
      save={{
        ...recount,
        mutate: (input) => recount.mutate(input, { onSuccess: () => setAgain(undefined) }),
      }}
      onCancel={() => setAgain(undefined)}
    >
      <p className="font-semibold">أعد العدّ أمام {closing.courierName}</p>
      <p className="text-muted">
        العدّ السابق {formatNumber(closing.counted)} محفوظ، ويراه المدير. بدأ العدّ{" "}
        {formatMoment(closing.startedAt)}
      </p>
    </CountPanel>
  );
}
