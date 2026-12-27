"use client";

import { type BranchDay, can, DAY_SUM_LABELS, type DaySums } from "@dahab/shared";
import { useInfiniteQuery } from "@tanstack/react-query";
import { BranchFilter } from "@/components/choices";
import { Page } from "@/components/page";
import { Lines, ListState, LoadMore, More, Panel, PanelTitle } from "@/components/ui";
import { DayClose } from "@/features/cash/day-close";
import { MoneyTabs } from "@/features/cash/money-tabs";
import { PaperList } from "@/features/cash/paper-list";
import { useFilters } from "@/lib/filters";
import { formatDate, formatMoment, formatNumber } from "@/lib/format";
import { branchDaysQuery } from "@/lib/money-queries";
import { useMe } from "@/lib/queries";

export default function BranchDaysPage() {
  const me = useMe();
  const [filters, setFilters] = useFilters("branchId");
  const branchId = me.branchId ?? (Number(filters.branchId) || null);
  const inBranch: Record<string, number> = branchId === null ? {} : { branchId };
  const query = useInfiniteQuery(branchDaysQuery(inBranch));
  const days = query.data?.pages.flatMap((page) => page.items) ?? [];
  return (
    <Page
      narrow
      title="إقفال اليوم"
      header={<MoneyTabs />}
      download={{ name: "branch-days", filters: inBranch }}
      actions={
        <BranchFilter
          value={filters.branchId}
          onChange={(chosen) => setFilters({ branchId: chosen })}
        />
      }
    >
      {branchId !== null && <DayClose branchId={branchId} />}
      {branchId !== null && can(me, "shipments.read") && <PaperList branchId={branchId} />}
      <Panel>
        <PanelTitle>أيام أُقفلت</PanelTitle>
        <div className="divide-y divide-line px-5 pb-2">
          {days.map((day) => (
            <ClosedDay key={day.id} day={day} withBranch={branchId === null} />
          ))}
        </div>
        <ListState query={query} empty={days.length === 0} emptyText="لم يُقفل يوم بعد." />
        <LoadMore query={query} />
      </Panel>
    </Page>
  );
}

const PARTS = Object.keys(DAY_SUM_LABELS) as (keyof DaySums)[];

const ClosedDay = ({ day, withBranch }: { day: BranchDay; withBranch: boolean }) => (
  <More
    label={
      <>
        {withBranch && `${day.branchName}، `}
        {formatDate(day.day)}: بقي {formatNumber(day.sums.closing)}
      </>
    }
  >
    <Lines
      items={PARTS.map((part) => [
        DAY_SUM_LABELS[part],
        <bdi key={part} dir="ltr">
          {formatNumber(day.sums[part])}
        </bdi>,
      ])}
    />
    <p className="pb-3 text-muted">
      أقفله {day.closedByName}، {formatMoment(day.closedAt)}
      {day.absent > 0 && `. مندوبون منقطعون: ${formatNumber(day.absent)}`}
      {day.note && `. ${day.note}`}
    </p>
  </More>
);
