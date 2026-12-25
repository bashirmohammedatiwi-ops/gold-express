"use client";

import {
  type CashClosing,
  can,
  DESK_STATE_LABELS,
  type DeskRow,
  type DeskState,
  type NoteCounts,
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
  PanelTitle,
  Pick,
  Picks,
  WorkColumns,
  WorkPanel,
} from "@/components/ui";
import type { WorkBranch } from "@/components/with-branch";
import { api } from "@/lib/api";
import { useFilters } from "@/lib/filters";
import { formatMoment, formatNumber } from "@/lib/format";
import { closingQuery, deskQuery } from "@/lib/money-queries";
import { useMe, useSave } from "@/lib/queries";
import { worksAt } from "@/lib/work";
import { ClosingResult } from "./closing-result";
import { MoneyTabs } from "./money-tabs";
import { CountPanel } from "./note-counter";

const DOTS: Record<DeskState, DotTone> = {
  counted: "bad",
  waiting: "warn",
  out: "none",
  closed: "good",
};
const isReady = ({ state }: DeskRow) => state === "counted" || state === "waiting";

/** نقد المندوبين اليوم: الأول في القائمة مفتوح، وبعد إقفاله يُفتح التالي بضغطة */
export function CashDesk({ branch: { id: branchId, name, back } }: { branch: WorkBranch }) {
  const query = useQuery(deskQuery(branchId));
  const [{ courierId }, setFilters] = useFilters("courierId", "branchId");
  const rows = query.data ?? [];
  const row = rows.find((other) => other.courierId === courierId) ?? rows.find(isReady) ?? rows[0];
  const next = rows.find((other) => isReady(other) && other.courierId !== row?.courierId);
  const closed = rows.filter(({ state }) => state === "closed").length;
  const open = (id: string) => setFilters({ courierId: id });
  return (
    <Page
      work
      title={row?.courierName ?? "نقد المندوبين"}
      description={row ? `نقد المندوب، ${name}` : name}
      {...(back && { back })}
      header={<MoneyTabs />}
      download={{ name: "cash-desk", filters: { branchId } }}
    >
      {row ? (
        <WorkColumns
          list={
            <Panel>
              <PanelTitle>
                أُقفل {formatNumber(closed)} من {formatNumber(rows.length)}
              </PanelTitle>
              <Picks label="المندوبون">
                {rows.map((other) => (
                  <Pick
                    key={other.courierId}
                    tone={DOTS[other.state]}
                    title={other.courierName}
                    aside={DESK_STATE_LABELS[other.state]}
                    chosen={other === row}
                    onPick={() => open(other.courierId)}
                  />
                ))}
              </Picks>
            </Panel>
          }
        >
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
  if (state === "out") return <StillOut courierId={courierId} />;
  if (closingId !== null) return <Closing id={closingId} next={next} />;
  if (!worksAt(me, branchId, "cash.receive")) {
    return <WorkPanel>ينتظر المحاسب ليعدّ نقده. لا يظهر مبلغه قبل العدّ.</WorkPanel>;
  }
  return <FirstCount courierId={courierId} onCounted={onCounted} />;
}

function StillOut({ courierId }: { courierId: string }) {
  const me = useMe();
  return (
    <WorkPanel
      actions={
        can(me, "couriers.witness") && (
          <ButtonLink size="main" href={`/couriers/${courierId}`}>
            افتح يومه
          </ButtonLink>
        )
      }
    >
      <b className="text-lg">شحناته لم تُؤكد بعد</b>
      <p>يؤكد المخزن ما عاد وما بقي معه أولاً، ثم تعدّ نقده.</p>
    </WorkPanel>
  );
}

/** القائمة تعرف نتيجة العدّ بعده، فيبقى المندوب نفسه مفتوحاً */
function FirstCount({ courierId, onCounted }: { courierId: string; onCounted: () => void }) {
  const count = useSave((notes: NoteCounts) =>
    api<CashClosing>(`/couriers/${courierId}/cash-counts`, { method: "POST", body: { notes } }),
  );
  return (
    <CountPanel
      save={{ ...count, mutate: (notes) => count.mutate(notes, { onSuccess: onCounted }) }}
    />
  );
}

function Closing({ id, next }: { id: number; next: ReactNode }) {
  const me = useMe();
  const query = useQuery(closingQuery(id));
  const [again, setAgain] = useState(false);
  const closing = query.data;
  const recount = useSave((notes: NoteCounts) =>
    api(
      closing && can(me, "cash.receive")
        ? `/couriers/${closing.courierId}/cash-counts`
        : `/cash-closings/${id}/counts`,
      { method: "POST", body: { notes } },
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
        mutate: (notes) => recount.mutate(notes, { onSuccess: () => setAgain(false) }),
      }}
      onCancel={() => setAgain(false)}
    >
      <p className="font-semibold">أعد العدّ أمام {closing.courierName}</p>
      <p className="text-muted">
        العدّ السابق {formatNumber(closing.counted)} محفوظ، ويراه المدير. بدأ الإقفال{" "}
        {formatMoment(closing.startedAt)}
      </p>
    </CountPanel>
  );
}
