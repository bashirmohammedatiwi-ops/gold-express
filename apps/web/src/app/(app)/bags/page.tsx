"use client";

import { can } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useTransition } from "react";
import { NamedOptions } from "@/components/choices";
import { Page } from "@/components/page";
import { Button, FilterSelect, ListState, Panel } from "@/components/ui";
import { BagList } from "@/features/trips/bag-list";
import { useTripScope } from "@/features/trips/trip-scope";
import { useFilters } from "@/lib/filters";
import { branchesQuery } from "@/lib/queries";
import { bagsQuery } from "@/lib/work-queries";

export default function BagsPage() {
  const { me, scope, allowed } = useTripScope();
  const [filters, setFilters] = useFilters("branchId");
  const [changing, transition] = useTransition();
  const own = me.scope === "branch";

  const multi = allowed && !own && can(me, "branches.read");
  const directory = useQuery({
    ...branchesQuery,
    queryKey: [...branchesQuery.queryKey, "bags", scope],
    enabled: multi,
    retry: false,
  });
  const branches =
    multi && directory.isSuccess
      ? directory.data.filter((b) => me.scope === "company" || b.regionId === me.regionId)
      : [];
  const { branchId } = filters;
  const checking = !!branchId && multi && directory.isPending;
  const valid =
    allowed &&
    (!branchId ||
      (own ? String(me.branchId) === branchId : branches.some((b) => String(b.id) === branchId)));
  const base = bagsQuery(branchId);
  const query = useQuery({
    ...base,
    queryKey: [...base.queryKey, scope],
    enabled: valid && !changing,
    retry: false,
    refetchOnMount: "always",
    staleTime: 0,
  });
  const change = (value: string) => transition(() => setFilters({ branchId: value }));
  const ready =
    valid && !changing && query.isSuccess && query.isFetchedAfterMount && !query.isPaused;
  const branch = own ? me.branchId : Number(branchId) || null;
  const bags = ready
    ? query.data.filter((b) => !branch || b.fromBranchId === branch || b.toBranchId === branch)
    : [];
  return (
    <Page
      title="الأكياس"
      description="آخر 200 كيس وارد وصادر"
      {...(ready && bags.length > 0 && { download: { name: "bags", filters } })}
    >
      {multi && (
        <FilterSelect
          label="الفرع"
          value={branchId}
          disabled={changing || directory.isPending}
          onChange={(event) => change(event.target.value)}
        >
          <option value="">كل الفروع</option>
          {branchId && !valid && (
            <option disabled value={branchId}>
              خارج القائمة
            </option>
          )}
          <NamedOptions items={branches} />
        </FilterSelect>
      )}
      {multi && directory.isError && <ListState query={directory} empty emptyText="" />}
      {checking || changing || query.isPaused ? (
        <p role="status">بانتظار تحديث الأكياس…</p>
      ) : !valid ? (
        <Panel className="p-4">
          <p role="alert">الفرع المحدد غير متاح ضمن نطاق عملك.</p>
          {branchId && <Button onClick={() => change("")}>إزالة تصفية الفرع</Button>}
        </Panel>
      ) : (
        <>
          <BagList
            key={JSON.stringify([scope, branchId])}
            bags={bags}
            branch={branch}
            ready={ready}
            paused={!ready || query.isFetching}
          />
          {!ready && (
            <ListState
              query={{ isPending: !query.isError, error: query.error, refetch: query.refetch }}
              empty
              emptyText=""
            />
          )}
        </>
      )}
    </Page>
  );
}
