"use client";

import { type BranchDay, can, DAY_SUM_LABELS, type DaySums } from "@dahab/shared";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useState } from "react";
import { BranchFilter } from "@/components/choices";
import { Page } from "@/components/page";
import {
  BigAmount,
  Lines,
  ListState,
  LoadMore,
  More,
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
import { formatDate, formatMoment, formatNumber } from "@/lib/format";
import { branchDaysQuery } from "@/lib/money-queries";
import { useMe } from "@/lib/queries";

export default function BranchDaysPage() {
  const me = useMe();
  const [filters, setFilters] = useFilters("branchId");
  const branchId = me.branchId ?? (Number(filters.branchId) || null);
  const inBranch: Record<string, number> = branchId === null ? {} : { branchId };
  return (
    <Page
      title="إنهاء يوم الفرع"
      download={{ name: "branch-days", filters: inBranch }}
      actions={
        <BranchFilter
          value={filters.branchId}
          onChange={(chosen) => setFilters({ branchId: chosen })}
        />
      }
    >
      {branchId === null ? (
        <CompanyDays />
      ) : (
        <div className="grid items-start gap-4.5 xl:grid-cols-[1.6fr_1fr]">
          <div className="flex min-w-0 flex-col gap-4.5">
            <DayClose branchId={branchId} />
            {can(me, "shipments.read") && <PaperList branchId={branchId} />}
          </div>
          <BranchDays branchId={branchId} />
        </div>
      )}
    </Page>
  );
}

const PARTS = Object.keys(DAY_SUM_LABELS) as (keyof DaySums)[];

/** أيام الفرع بجانب إنهاء يومه، ويُفتح كل يوم في مكانه */
function BranchDays({ branchId }: { branchId: number }) {
  const query = useInfiniteQuery(branchDaysQuery({ branchId }));
  const days = query.data?.pages.flatMap((page) => page.items) ?? [];
  return (
    <Panel className="bg-sand!">
      <PanelTitle>أيام انتهت</PanelTitle>
      <div className="divide-y divide-line px-5 pb-2">
        {days.map((day) => (
          <More
            key={day.id}
            label={`${formatDate(day.day)}: بقي ${formatNumber(day.sums.closing)}`}
          >
            <DaySheet day={day} />
          </More>
        ))}
      </div>
      <ListState query={query} empty={days.length === 0} emptyText="لم ينتهِ يوم بعد." />
      <LoadMore query={query} />
    </Panel>
  );
}

/** أيام الفروع كلها عند الإدارة: القائمة، وبجانبها حساب اليوم المفتوح */
function CompanyDays() {
  const query = useInfiniteQuery(branchDaysQuery({}));
  const days = query.data?.pages.flatMap((page) => page.items) ?? [];
  const [picked, setPicked] = useState<number>();
  const chosen = days.find(({ id }) => id === picked) ?? days[0];
  if (!chosen) {
    return (
      <Panel>
        <ListState query={query} empty emptyText="لم ينتهِ يوم بعد." />
      </Panel>
    );
  }
  const nameOf = (day: BranchDay) => `${day.branchName}، ${formatDate(day.day)}`;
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
                detail={formatDate(day.day)}
                aside={formatNumber(day.sums.closing)}
                chosen={day === chosen}
                onPick={() => setPicked(day.id)}
              />
            ))}
          </Picks>
          <LoadMore query={query} />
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
