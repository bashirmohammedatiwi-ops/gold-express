"use client";

import { CHARGE_VIEW_CODES, CHARGE_VIEWS, type Charge, type ChargeView } from "@dahab/shared";
import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import { BranchFilter } from "@/components/choices";
import { Page } from "@/components/page";
import { Dot, ListState, LoadMore, Panel, Row, Rows, Toggle } from "@/components/ui";
import { ProblemTabs } from "@/features/cases/problem-tabs";
import { useFilters } from "@/lib/filters";
import { formatNumber } from "@/lib/format";
import { chargesQuery } from "@/lib/work-queries";
import { dotOf, stateOf } from "./charge-state";

const EMPTY: Record<ChargeView, string> = {
  deciding: "لا موظف في إجراء تحميل.",
  consent: "لا قرار ينتظر موافقة موظف.",
  paying: "لا موظف يسدد أقساطاً.",
  done: "لم ينته أي إجراء بعد.",
};

/** كل موظف عليه إجراء أو دين، من إبلاغه حتى آخر قسط */
export function ChargeList() {
  const [filters, setFilters] = useFilters("view", "branchId");
  const view = CHARGE_VIEW_CODES.find((code) => code === filters.view) ?? "deciding";
  const shown = { view, branchId: filters.branchId };
  const query = useInfiniteQuery({ ...chargesQuery(shown), placeholderData: keepPreviousData });
  const items = query.data?.pages.flatMap((page) => page.items) ?? [];
  return (
    <Page
      work
      title="تحميل الموظفين"
      description="الأصل أن الشركة تتحمل. لا يُخصم شيء قبل موافقة مكتوبة"
      header={<ProblemTabs />}
      download={{ name: "charges", filters: shown }}
    >
      <div className="flex flex-wrap gap-2.5">
        {CHARGE_VIEW_CODES.map((code) => (
          <Toggle key={code} pressed={code === view} onChange={() => setFilters({ view: code })}>
            {CHARGE_VIEWS[code]}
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
                mark={<Dot tone={dotOf(item)} />}
                title={item.userName}
                detail={[item.branchName ?? "الإدارة العامة", stateOf(item)].join("، ")}
                aside={<b className="tabular-nums">{formatNumber(shownAmount(item))}</b>}
                href={`/charges/${item.id}`}
              />
            ))}
          </Rows>
        )}
        <ListState query={query} empty={items.length === 0} emptyText={EMPTY[view]} />
        <LoadMore query={query} />
      </Panel>
    </Page>
  );
}

const shownAmount = ({ stage, remaining, amount, value }: Charge): number =>
  stage === "instalments" ? remaining : stage === "refund" ? -remaining : (amount ?? value);
