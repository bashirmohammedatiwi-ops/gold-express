"use client";

import { RETURN_LISTS, RETURN_SIZE_LABELS, type ReturnGroup, type ReturnList } from "@dahab/shared";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useTransition } from "react";
import { LabelOptions } from "@/components/choices";
import { Page } from "@/components/page";
import { Button, FilterSelect, FormError, ListState, LoadMore, Panel } from "@/components/ui";
import type { WorkBranch } from "@/components/with-branch";
import { useStartScan } from "@/features/scan/use-start-scan";
import { queryString } from "@/lib/api";
import { useFilters } from "@/lib/filters";
import { formatNumber } from "@/lib/format";
import { meQuery, useMe } from "@/lib/queries";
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
  const [changing, transition] = useTransition();
  const change = (patch: Partial<typeof filters>) => transition(() => setFilters(patch));
  const me = useMe();
  const cover = useQuery(meQuery).data?.cover?.id;
  const scope = [me.id, cover, me.scope, me.regionId, me.role, me.permissions];
  const scoped = <T extends { queryKey: readonly unknown[] }>(base: T) => ({
    ...base,
    queryKey: [...base.queryKey, scope],
    retry: false,
    refetchOnMount: "always" as const,
  });
  const counts = useQuery(scoped(returnCountsQuery(id, size)));
  const destinations = useQuery(scoped(returnGroupsQuery(id, list, size)));
  const groups = destinations.isSuccess ? destinations.data : [];
  const query = useInfiniteQuery(scoped(returnsQuery(shown)));
  const rows =
    changing || query.isError ? [] : (query.data?.pages.flatMap((page) => page.items) ?? []);
  const chosenKey = queryString({ merchantId, toBranchId, tripId });
  const next = groups.find((group) => (chosenKey ? keyOf(group) === chosenKey : group.waiting > 0));
  const ready =
    rows.length > 0 &&
    counts.isSuccess &&
    counts.data[list] > 0 &&
    destinations.isSuccess &&
    (!chosenKey || !!next);
  const total = (chosenKey ? next?.count : counts.data?.[list]) ?? 0;
  const paused =
    changing ||
    counts.isPaused ||
    destinations.isPaused ||
    query.isPaused ||
    query.isFetching ||
    counts.isFetching ||
    destinations.isFetching;
  // تبقى عملية فتح المسح حيّة حتى لو تغيرت الجهة المقترحة أثناء تحديث القوائم.
  const scan = useStartScan("/returns");
  const locked = useRef(false);
  useEffect(() => {
    if (scan.error) locked.current = false;
  }, [scan.error]);
  const canScan = worksAt(me, id, "shipments.store");
  const choose = (key: string) => {
    const group = groups.find((one) => keyOf(one) === key);
    change({ ...NO_GROUP, ...(group && filterOf(group)) });
  };
  return (
    <Page
      title="الراجع"
      description={name}
      {...(back && { back })}
      {...(ready && !paused && { download: { name: "returns", filters: shown } })}
      header={
        <ReturnTabs
          counts={counts.isSuccess ? counts.data : undefined}
          open={list}
          hrefOf={(to) => `/returns${queryString({ branchId: filters.branchId, list: to, size })}`}
        />
      }
    >
      {counts.isError && <ListState query={counts} empty emptyText="" />}
      {destinations.isError && <ListState query={destinations} empty emptyText="" />}
      <div className="flex flex-wrap items-center gap-2.5">
        {(groups.length > 1 || chosenKey) && (
          <FilterSelect
            label={list === "from_branches" ? "الرحلة" : "لمن يذهب"}
            value={chosenKey}
            disabled={changing || !destinations.isSuccess}
            onChange={(event) => choose(event.target.value)}
          >
            <option value="">{list === "from_branches" ? "كل الرحلات" : "كل الجهات"}</option>
            {chosenKey && !next && <option value={chosenKey}>الجهة غير متاحة</option>}
            {groups.map((group) => (
              <option key={keyOf(group)} value={keyOf(group)}>
                {group.kind === "load" && !group.subject?.startsWith("فرع") && "فرع "}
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
          disabled={changing}
          onChange={(event) => change({ size: event.target.value })}
        >
          <option value="">كلي وجزئي</option>
          <LabelOptions labels={RETURN_SIZE_LABELS} />
        </FilterSelect>
        {(chosenKey || size) && (
          <Button variant="secondary" onClick={() => change({ ...NO_GROUP, size: "" })}>
            مسح الفلاتر
          </Button>
        )}
        {ready && rows.length < total && (
          <span className="text-sm text-muted lg:ms-auto" role="status">
            المعروض {formatNumber(rows.length)} من {formatNumber(total)}
          </span>
        )}
      </div>
      <FormError error={scan.error} />
      {canScan &&
        ready &&
        next &&
        next.waiting > 0 &&
        (size ? (
          <div className="flex flex-wrap items-center gap-3 text-sm">
            جلسة المسح تشمل الراجع الكلي والجزئي.
            <Button variant="secondary" onClick={() => change({ size: "" })}>
              عرض النوعين للمسح
            </Button>
          </div>
        ) : (
          <ReturnNext
            key={JSON.stringify([id, list, chosenKey, keyOf(next), next.subjectId])}
            paused={paused}
            scan={{
              ...scan,
              start: (body, back) => {
                if (locked.current) return;
                locked.current = true;
                scan.start(body, back);
              },
            }}
            group={next}
            branchId={id}
          />
        ))}
      <Panel>
        {rows.length > 0 && <ReturnTable rows={rows} />}
        <ListState
          query={{
            isPending: changing || query.isPending,
            error: query.error,
            refetch: query.refetch,
          }}
          empty={rows.length === 0}
          emptyText={chosenKey || size ? "لا شيء بهذا الفلتر." : EMPTY[list]}
        />
        {!query.isError && !changing && <LoadMore query={query} />}
      </Panel>
    </Page>
  );
}
