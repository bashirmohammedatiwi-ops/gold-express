"use client";

import {
  CASE_KIND_LABELS,
  CASE_VIEW_CODES,
  CASE_VIEWS,
  type Case,
  type CaseCounts,
  type CaseView,
  can,
} from "@dahab/shared";
import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { BranchFilter, LabelOptions } from "@/components/choices";
import { Page } from "@/components/page";
import {
  Button,
  Dot,
  FilterSelect,
  ListState,
  LoadMore,
  Panel,
  PanelTitle,
  Row,
  Rows,
  Toggle,
} from "@/components/ui";
import { useFilters } from "@/lib/filters";
import { formatNumber } from "@/lib/format";
import { useMe } from "@/lib/queries";
import { caseCountsQuery, casesQuery } from "@/lib/work-queries";
import { openCases, stateOf, toneOf } from "./case-state";
import { ProblemTabs, useProblems } from "./problem-tabs";
import { ReportDialog } from "./report-dialog";

const EMPTY: Record<CaseView, string> = {
  mine: "لا شيء ينتظرك الآن.",
  working: "لا قضية عند الموظفين.",
  waiting: "لا ننتظر أحداً.",
  deciding: "لا قضية تنتظر قراراً.",
  closed: "لا توجد قضايا مغلقة.",
};

/** كل القضايا بحسب عند من هي الآن. الأقرب موعداً أولاً */
export function CaseList() {
  const me = useMe();
  const router = useRouter();
  const { title } = useProblems();
  const [filters, setFilters] = useFilters("view", "branchId", "kind");
  const [reporting, setReporting] = useState(false);
  const { branchId, kind } = filters;
  const counting = useQuery(caseCountsQuery(branchId));
  const counts = counting.data;
  const views = CASE_VIEW_CODES.filter((code) => code !== "mine" || can(me, "cases.work"));
  const asked = views.find((code) => code === filters.view);
  const view = asked ?? (counts?.views.mine ? "mine" : "working");
  const shown = { view, branchId, kind };
  const query = useInfiniteQuery({
    ...casesQuery(shown),
    enabled: asked !== undefined || !counting.isPending,
    placeholderData: keepPreviousData,
  });
  const cases = query.data?.pages.flatMap((page) => page.items) ?? [];
  return (
    <Page
      work
      title={title}
      description={counts && summaryOf(counts)}
      header={<ProblemTabs />}
      download={{ name: "cases", filters: shown }}
      actions={
        can(me, "cases.work") && (
          <Button variant="secondary" onClick={() => setReporting(true)}>
            <Plus aria-hidden className="size-4" />
            بلّغ عن مشكلة
          </Button>
        )
      }
    >
      <div className="flex flex-wrap gap-2.5">
        {views.map((code) => (
          <Toggle key={code} pressed={code === view} onChange={() => setFilters({ view: code })}>
            {CASE_VIEWS[code]}
            {code !== "closed" && counts && (
              <b className="ms-2 tabular-nums">{formatNumber(counts.views[code])}</b>
            )}
          </Toggle>
        ))}
        <FilterSelect
          label="النوع"
          value={kind}
          onChange={(event) => setFilters({ kind: event.target.value })}
        >
          <option value="">كل الأنواع</option>
          <LabelOptions labels={CASE_KIND_LABELS} />
        </FilterSelect>
        <BranchFilter value={branchId} onChange={(id) => setFilters({ branchId: id })} />
      </div>
      <Panel className="max-w-4xl">
        <CaseRows cases={cases} withOwner={view !== "mine"} />
        <ListState query={query} empty={cases.length === 0} emptyText={EMPTY[view]} />
        <LoadMore query={query} />
      </Panel>
      {counts && counts.repeated.length > 0 && (
        <RepeatedPanel
          repeated={counts.repeated}
          hrefOf={(at, repeatedKind) => `/cases?view=${view}&branchId=${at}&kind=${repeatedKind}`}
        />
      )}
      {reporting && (
        <ReportDialog
          onDone={(id) => router.push(`/cases/${id}`)}
          onClose={() => setReporting(false)}
        />
      )}
    </Page>
  );
}

function summaryOf({ views, late }: CaseCounts): string {
  return [
    `${formatNumber(openCases(views))} مفتوحة`,
    views.mine > 0 && `منها ${formatNumber(views.mine)} دورك`,
    late > 0 && `و${formatNumber(late)} تجاوزت مهلتها`,
  ]
    .filter(Boolean)
    .join("، ");
}

export const CaseRows = ({ cases, withOwner = true }: { cases: Case[]; withOwner?: boolean }) =>
  cases.length > 0 && (
    <Rows>
      {cases.map((item) => (
        <Row
          key={item.id}
          mark={<Dot tone={toneOf(item)} />}
          title={CASE_KIND_LABELS[item.kind]}
          detail={[
            item.branchName ?? "الإدارة العامة",
            stateOf(item),
            withOwner && !item.closedAt && item.ownerName,
          ]
            .filter(Boolean)
            .join("، ")}
          href={`/cases/${item.id}`}
        />
      ))}
    </Rows>
  );

/** مشكلة تتكرر في مكان واحد سببها غير سبب القضية الواحدة */
const RepeatedPanel = ({
  repeated,
  hrefOf,
}: {
  repeated: CaseCounts["repeated"];
  hrefOf: (branchId: number, kind: string) => string;
}) => (
  <Panel className="max-w-4xl">
    <PanelTitle>أين تتكرر؟</PanelTitle>
    <Rows>
      {repeated.map(({ branchId, branchName, kind, count }) => (
        <Row
          key={`${branchId} ${kind}`}
          mark={<Dot tone="warn" />}
          title={`${CASE_KIND_LABELS[kind]}، ${branchName}`}
          detail={`${formatNumber(count)} في 30 يوماً`}
          href={hrefOf(branchId, kind)}
        />
      ))}
    </Rows>
  </Panel>
);
