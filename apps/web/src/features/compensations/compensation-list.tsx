"use client";

import {
  COMPENSATION_REASONS,
  COMPENSATION_STATUSES,
  COMPENSATION_VIEWS,
  type Compensation,
} from "@dahab/shared";
import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import { BranchFilter } from "@/components/choices";
import { Page } from "@/components/page";
import { Dot, type DotTone, ListState, LoadMore, Panel, Row, Rows, Toggle } from "@/components/ui";
import { ProblemTabs } from "@/features/cases/problem-tabs";
import { useFilters } from "@/lib/filters";
import { formatMoment, formatNumber } from "@/lib/format";
import { compensationsQuery } from "@/lib/work-queries";

const VIEWS = {
  waiting: { label: "تنتظر الموافقة", empty: "لا تعويض ينتظر الموافقة." },
  answer: { label: "تنتظر جواب التاجر", empty: "لا ننتظر جواب تاجر." },
  done: { label: "انتهت", empty: "لم ينته أي تعويض بعد." },
};

/** تعويضات التجار من الاقتراح إلى مستحقهم. كل واحد يُقرر من قضيته، وفيها دليله */
export function CompensationList() {
  const [filters, setFilters] = useFilters("view", "branchId");
  const view = COMPENSATION_VIEWS.find((code) => code === filters.view) ?? "waiting";
  const shown = { view, branchId: filters.branchId };
  const query = useInfiniteQuery({
    ...compensationsQuery(shown),
    placeholderData: keepPreviousData,
  });
  const items = query.data?.pages.flatMap((page) => page.items) ?? [];
  return (
    <Page
      work
      title="التعويضات"
      header={<ProblemTabs />}
      download={{ name: "compensations", filters: shown }}
    >
      <div className="flex flex-wrap gap-2.5">
        {COMPENSATION_VIEWS.map((code) => (
          <Toggle key={code} pressed={code === view} onChange={() => setFilters({ view: code })}>
            {VIEWS[code].label}
          </Toggle>
        ))}
        <BranchFilter value={filters.branchId} onChange={(branchId) => setFilters({ branchId })} />
      </div>
      <Panel className="max-w-4xl">
        {items.length > 0 && (
          <Rows>
            {items.map((item) => (
              <Row
                key={item.id}
                mark={<Dot tone={toneOf(item)} />}
                title={item.merchantName}
                detail={`${COMPENSATION_REASONS[item.reason]}، ${item.branchName}، ${stateOf(item)}`}
                aside={
                  <b className="tabular-nums">
                    {item.amount === null ? "بلا مبلغ" : formatNumber(item.amount)}
                  </b>
                }
                href={`/cases/${item.caseId}`}
              />
            ))}
          </Rows>
        )}
        <ListState query={query} empty={items.length === 0} emptyText={VIEWS[view].empty} />
        <LoadMore query={query} />
      </Panel>
    </Page>
  );
}

function toneOf({ status }: Compensation): DotTone {
  if (status === "paid") return "good";
  return status === "rejected" || status === "taken_back" ? "none" : "warn";
}

function stateOf({ status, payBy, paidAt, proposedAt, steps }: Compensation): string {
  if (steps.includes("approve")) return "تنتظر موافقتك";
  if (status === "approved" && payBy) return `تدخل مستحقه ${formatMoment(payBy)}`;
  return `${COMPENSATION_STATUSES[status]}، ${formatMoment(paidAt ?? proposedAt)}`;
}
