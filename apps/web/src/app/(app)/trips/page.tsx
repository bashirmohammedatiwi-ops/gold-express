"use client";

import { TRIP_STATUS_LABELS } from "@dahab/shared";
import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useState } from "react";
import { BranchFilter, LabelOptions } from "@/components/choices";
import { Page } from "@/components/page";
import { SectionTabs } from "@/components/section-tabs";
import { Button, FilterSelect, ListState, LoadMore, Panel } from "@/components/ui";
import { TripDialog } from "@/features/trips/trip-dialog";
import { TripTable } from "@/features/trips/trip-table";
import { useFilters } from "@/lib/filters";
import { STORE_TABS } from "@/lib/nav-tabs";
import { useMe } from "@/lib/queries";
import { worksAt } from "@/lib/work";
import { tripsQuery } from "@/lib/work-queries";

const HEADINGS = { in: "القادمة إلى الفرع", out: "الخارجة منه" };

export default function TripsPage() {
  const me = useMe();
  const [filters, setFilters] = useFilters("branchId", "heading", "status");
  const branchId = me.branchId === null ? filters.branchId : String(me.branchId);
  const shown = { ...filters, branchId };
  const query = useInfiniteQuery({ ...tripsQuery(shown), placeholderData: keepPreviousData });
  const trips = query.data?.pages.flatMap((page) => page.items) ?? [];
  const [adding, setAdding] = useState(false);
  return (
    <Page
      title="الرحلات"
      description="ما ينتقل بين الفروع، ومع أي سائق"
      header={<SectionTabs label="شاشات العمليات" tabs={STORE_TABS} />}
      download={{ name: "trips", filters: shown }}
      actions={
        me.branchId !== null &&
        worksAt(me, me.branchId, "shipments.store") && (
          <Button onClick={() => setAdding(true)}>
            <Plus aria-hidden className="size-4" />
            رحلة جديدة
          </Button>
        )
      }
    >
      <div className="flex flex-wrap gap-2.5">
        <BranchFilter
          value={filters.branchId}
          onChange={(next) => setFilters({ branchId: next, heading: "" })}
        />
        {branchId && (
          <FilterSelect
            label="الاتجاه"
            value={filters.heading}
            onChange={(event) => setFilters({ heading: event.target.value })}
          >
            <option value="">القادمة والخارجة</option>
            <LabelOptions labels={HEADINGS} />
          </FilterSelect>
        )}
        <FilterSelect
          label="الحالة"
          value={filters.status}
          onChange={(event) => setFilters({ status: event.target.value })}
        >
          <option value="">كل الحالات</option>
          <LabelOptions labels={TRIP_STATUS_LABELS} />
        </FilterSelect>
      </div>
      <Panel>
        {trips.length > 0 && <TripTable trips={trips} />}
        <ListState query={query} empty={trips.length === 0} emptyText="لا توجد رحلات هنا." />
        <LoadMore query={query} />
      </Panel>
      {adding && me.branchId !== null && (
        <TripDialog fromBranchId={me.branchId} onClose={() => setAdding(false)} />
      )}
    </Page>
  );
}
