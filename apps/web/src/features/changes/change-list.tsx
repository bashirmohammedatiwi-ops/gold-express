"use client";

import { CHANGE_VIEWS, type ChangeView } from "@dahab/shared";
import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import { BranchFilter } from "@/components/choices";
import { Page } from "@/components/page";
import { ListState, LoadMore, Panel, Toggle } from "@/components/ui";
import { ProblemTabs } from "@/features/cases/problem-tabs";
import { useFilters } from "@/lib/filters";
import { worksInStore } from "@/lib/nav";
import { useMe } from "@/lib/queries";
import { changesQuery } from "@/lib/work-queries";
import { ChangeCard, ChangeCards } from "./change-card";

const BACK = { href: "/store", label: "رجوع إلى عمل المخزن" };
const VIEWS = Object.keys(CHANGE_VIEWS) as ChangeView[];
const EMPTY: Record<ChangeView, string> = {
  waiting: "لا تغيير ينتظر التأكيد.",
  asked: "لا طلب من التجار ينتظر قراراً.",
  stuck: "لا تغيير متعذر الآن.",
  all: "لم يُطلب تغيير بعد.",
};

/** ما ينتظر أن يؤكده المخزن أو المندوب. الأقدم أولاً */
export function ChangeListPage() {
  const inStore = worksInStore(useMe());
  const [filters, setFilters] = useFilters("view", "branchId");
  const { branchId } = filters;
  const view = VIEWS.find((code) => code === filters.view) ?? "waiting";
  const query = useInfiniteQuery({
    ...changesQuery({ view, branchId }),
    placeholderData: keepPreviousData,
  });
  const changes = query.data?.pages.flatMap((page) => page.items) ?? [];
  return (
    <Page
      work
      title="تغييرات الشحنات"
      description="طلبها التاجر أو الزبون، ولا تخرج الشحنة قبل تأكيدها"
      {...(inStore ? { back: BACK } : { header: <ProblemTabs /> })}
      download={{ name: "changes", filters: { view, branchId } }}
    >
      <div className="flex flex-wrap gap-2.5">
        {VIEWS.map((code) => (
          <Toggle key={code} pressed={code === view} onChange={() => setFilters({ view: code })}>
            {CHANGE_VIEWS[code]}
          </Toggle>
        ))}
        <BranchFilter value={branchId} onChange={(id) => setFilters({ branchId: id })} />
      </div>
      <Panel className="max-w-4xl">
        {changes.length > 0 && (
          <ChangeCards label={CHANGE_VIEWS[view]}>
            {changes.map((change) => (
              <ChangeCard key={change.id} change={change} linked />
            ))}
          </ChangeCards>
        )}
        <ListState query={query} empty={changes.length === 0} emptyText={EMPTY[view]} />
        <LoadMore query={query} />
      </Panel>
    </Page>
  );
}
