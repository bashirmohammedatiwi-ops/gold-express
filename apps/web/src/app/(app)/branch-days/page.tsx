"use client";

import { type BranchDay, can, DAY_SUM_LABELS, type DaySums } from "@dahab/shared";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { BranchFilter } from "@/components/choices";
import { Page } from "@/components/page";
import {
  BigAmount,
  Button,
  Lines,
  ListState,
  LoadMore,
  More,
  Notice,
  Panel,
  PanelTitle,
  Pick,
  Picks,
  WorkColumns,
  WorkPanel,
} from "@/components/ui";
import { DayClose } from "@/features/cash/day-close";
import { PaperList } from "@/features/cash/paper-list";
import { useFilters } from "@/lib/filters";
import { dayText, formatMoment, formatNumber } from "@/lib/format";
import { branchDayQuery, branchDaysQuery } from "@/lib/money-queries";
import { cashBranch, useMoneyReader } from "@/lib/money-reader";

export default function BranchDaysPage() {
  const reader = useMoneyReader();
  const { me, scope } = reader;
  const [filters, setFilters] = useFilters("branchId");
  const filter = cashBranch(me, filters.branchId);
  const branchId = me.branchId ?? (filter ? Number(filter) : null);
  const inBranch: Record<string, number> = branchId === null ? {} : { branchId };
  const allowed =
    !!scope && (can(me, "cash.approve") || can(me, "cash.receive") || can(me, "money.read"));
  const enabled = allowed && filter !== null;
  const now = useQuery({
    ...branchDayQuery(branchId ?? 0, reader),
    enabled: enabled && branchId !== null,
  });
  const history = useInfiniteQuery({
    ...branchDaysQuery(inBranch, reader),
    enabled,
    gcTime: 0,
    retry: false,
  });
  if (!enabled)
    return (
      <Page title="إنهاء يوم الفرع">
        <Notice tone="warn">
          <p role="alert">
            {allowed ? "الفرع في الرابط غير متاح ضمن نطاقك." : "تعذّر التحقق من صلاحية إنهاء اليوم."}
          </p>
          {allowed && <Button onClick={() => setFilters({ branchId: "" })}>إزالة الفلتر</Button>}
        </Notice>
      </Page>
    );
  const ready = branchId === null || now.isSuccess;
  const days = history.isSuccess ? history.data.pages.flatMap((p) => p.items) : [];
  const list = { ...history, data: history.isSuccess ? history.data : undefined };
  return (
    <Page
      title="إنهاء يوم الفرع"
      download={ready && history.isSuccess ? { name: "branch-days", filters: inBranch } : undefined}
      actions={
        <BranchFilter value={filter} onChange={(chosen) => setFilters({ branchId: chosen })} />
      }
    >
      {branchId === null ? (
        <CompanyDays days={days} query={list} key={scope} />
      ) : !now.isSuccess ? (
        <Panel>
          <ListState query={{ ...now, data: undefined }} empty={false} emptyText="" />
        </Panel>
      ) : (
        <div
          key={JSON.stringify([branchId, scope, now.data.day])}
          className="grid items-start gap-4.5 xl:grid-cols-[1.6fr_1fr]"
        >
          <div className="flex min-w-0 flex-col gap-4.5">
            <DayClose branchId={branchId} day={now.data} />
            {can(me, "shipments.read") && <PaperList branchId={branchId} />}
          </div>
          <BranchDays query={list} days={days} />
        </div>
      )}
    </Page>
  );
}

const PARTS = Object.keys(DAY_SUM_LABELS) as (keyof DaySums)[];

/** أيام الفرع بجانب إنهاء يومه، ويُفتح كل يوم في مكانه */
type HistoryProps = {
  days: BranchDay[];
  query: {
    data: unknown;
    error: Error | null;
    isPending: boolean;
    refetch: () => unknown;
    hasNextPage: boolean;
    isFetchingNextPage: boolean;
    fetchNextPage: () => unknown;
  };
};
function BranchDays({ days, query }: HistoryProps) {
  return (
    <Panel className="bg-sand!">
      <PanelTitle>أيام انتهت</PanelTitle>
      <div className="divide-y divide-line px-5 pb-2">
        {days.map((day) => (
          <More key={day.id} label={`${dayText(day.day)}: بقي ${formatNumber(day.sums.closing)}`}>
            <DaySheet day={day} />
          </More>
        ))}
      </div>
      <ListState query={query} empty={days.length === 0} emptyText="لم ينتهِ يوم بعد." />
      {!query.error && <LoadMore query={query} />}
    </Panel>
  );
}

/** أيام الفروع كلها عند الإدارة: القائمة، وبجانبها حساب اليوم المفتوح */
function CompanyDays({ days, query }: HistoryProps) {
  const [picked, setPicked] = useState<number>();
  const chosen = days.find(({ id }) => id === picked) ?? days[0];
  if (!chosen) {
    return (
      <Panel>
        <ListState query={query} empty emptyText="لم ينتهِ يوم بعد." />
      </Panel>
    );
  }
  const nameOf = (day: BranchDay) => `${day.branchName}، ${dayText(day.day)}`;
  return (
    <WorkColumns
      current={nameOf(chosen)}
      list={
        <Panel>
          <Picks label="أيام انتهت">
            {days.map((day) => (
              <Pick
                key={day.id}
                tone={day.absent > 0 ? "warn" : "good"}
                title={day.branchName}
                detail={dayText(day.day)}
                aside={formatNumber(day.sums.closing)}
                chosen={day === chosen}
                onPick={() => setPicked(day.id)}
              />
            ))}
          </Picks>
          {!query.error && <LoadMore query={query} />}
        </Panel>
      }
    >
      <WorkPanel
        head={<BigAmount label={nameOf(chosen)}>{formatNumber(chosen.sums.closing)}</BigAmount>}
      >
        <DaySheet day={chosen} />
      </WorkPanel>
    </WorkColumns>
  );
}

const DaySheet = ({ day }: { day: BranchDay }) => (
  <>
    <Lines
      items={PARTS.map((part) => [
        DAY_SUM_LABELS[part],
        <bdi key={part} dir="ltr">
          {formatNumber(day.sums[part])}
        </bdi>,
      ])}
    />
    <p className="pb-3 text-muted">
      أنهاه {day.closedByName}، {formatMoment(day.closedAt)}
      {day.absent > 0 && `. مندوبون منقطعون: ${formatNumber(day.absent)}`}
      {day.note && `. ${day.note}`}
    </p>
  </>
);
