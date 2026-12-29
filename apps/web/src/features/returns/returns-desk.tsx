"use client";

import {
  RETURN_LIST_HINTS,
  RETURN_LISTS,
  RETURN_SIZE_LABELS,
  type ReturnGroup,
  type ReturnList,
} from "@dahab/shared";
import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { LabelOptions } from "@/components/choices";
import { Page } from "@/components/page";
import { FilterSelect, ListState, LoadMore, Panel } from "@/components/ui";
import type { WorkBranch } from "@/components/with-branch";
import { queryString } from "@/lib/api";
import { useFilters } from "@/lib/filters";
import { formatNumber } from "@/lib/format";
import { useMe } from "@/lib/queries";
import { worksAt } from "@/lib/work";
import { returnCountsQuery, returnGroupsQuery, returnsQuery } from "@/lib/work-queries";
import { ReturnNext } from "./return-next";
import { ReturnTable } from "./return-table";
import { ReturnTabs } from "./return-tabs";

const GROUP_FILTERS: Partial<Record<ReturnGroup["kind"], "merchantId" | "toBranchId" | "tripId">> =
  { to_merchant: "merchantId", load: "toBranchId", arrive: "tripId" };
/** فلتر الجهة وقيمته: تاجر، أو فرع، أو رحلة */
const filterOf = ({ kind, subjectId, toBranchId }: ReturnGroup) => ({
  [GROUP_FILTERS[kind] ?? "merchantId"]: String(kind === "load" ? toBranchId : subjectId),
});
const keyOf = (group: ReturnGroup): string => queryString(filterOf(group));
const NO_GROUP = { merchantId: "", toBranchId: "", tripId: "" };

const EMPTY: Record<ReturnList, string> = {
  in_store: "لا راجع في المخزن.",
  of_branches: "لا راجع لفروع أخرى هنا.",
  to_branches: "لا شيء جاهزاً للتحميل الآن.",
  from_branches: "لا راجع في الطريق إلينا.",
  to_merchants: "استلم التجار كل راجعهم.",
};

/** الراجع في هذا الفرع: خمسة أعداد يفتح كل منها قائمته، والخطوة التالية بزر واحد */
export function ReturnsDesk({ branch: { id, name, back } }: { branch: WorkBranch }) {
  const [filters, setFilters] = useFilters(
    ...(["branchId", "list", "size", "merchantId", "toBranchId", "tripId"] as const),
  );
  const list = RETURN_LISTS.find((one) => one === filters.list) ?? "in_store";
  const { merchantId, toBranchId, tripId, size } = filters;
  const shown = { branchId: id, list, size, merchantId, toBranchId, tripId };
  const counts = useQuery(returnCountsQuery(id)).data;
  const groups = useQuery(returnGroupsQuery(id, list)).data ?? [];
  const query = useInfiniteQuery({ ...returnsQuery(shown), placeholderData: keepPreviousData });
  const rows = query.data?.pages.flatMap((page) => page.items) ?? [];
  const chosenKey = queryString({ merchantId, toBranchId, tripId });
  const next = groups.find((group) => (chosenKey ? keyOf(group) === chosenKey : group.waiting > 0));
  const canScan = worksAt(useMe(), id, "shipments.store");
  const choose = (key: string) => {
    const group = groups.find((one) => keyOf(one) === key);
    setFilters({ ...NO_GROUP, ...(group && filterOf(group)) });
  };
  return (
    <Page
      title="الراجع"
      description={name}
      {...(back && { back })}
      download={{ name: "returns", filters: shown }}
      header={
        <ReturnTabs
          counts={counts}
          open={list}
          hrefOf={(to) => `/returns${queryString({ branchId: filters.branchId, list: to })}`}
        />
      }
    >
      {canScan && next && next.waiting > 0 && <ReturnNext group={next} branchId={id} />}
      <div className="flex flex-wrap items-center gap-2.5">
        {(groups.length > 1 || chosenKey) && (
          <FilterSelect
            label={list === "from_branches" ? "الرحلة" : "لمن يذهب"}
            value={chosenKey}
            onChange={(event) => choose(event.target.value)}
          >
            <option value="">{list === "from_branches" ? "كل الرحلات" : "كل الجهات"}</option>
            {groups.map((group) => (
              <option key={keyOf(group)} value={keyOf(group)}>
                {group.kind === "load" && "فرع "}
                {group.subject}
                {group.kind === "arrive" && `، رحلة ${group.subjectId}`} (
                {formatNumber(group.count)})
              </option>
            ))}
          </FilterSelect>
        )}
        <FilterSelect
          label="النوع"
          value={size}
          onChange={(event) => setFilters({ size: event.target.value })}
        >
          <option value="">كلي وجزئي</option>
          <LabelOptions labels={RETURN_SIZE_LABELS} />
        </FilterSelect>
        <p className="min-w-0 flex-1 basis-64 text-muted">{RETURN_LIST_HINTS[list]}</p>
      </div>
      <Panel>
        {rows.length > 0 && <ReturnTable rows={rows} />}
        <ListState
          query={query}
          empty={rows.length === 0}
          emptyText={chosenKey || size ? "لا شيء بهذا الفلتر." : EMPTY[list]}
        />
        <LoadMore query={query} />
      </Panel>
    </Page>
  );
}
