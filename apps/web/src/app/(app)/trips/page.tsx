"use client";

import { can, periodSaid, TRIP_COSTS, TRIP_STATUS_LABELS } from "@dahab/shared";
import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useState } from "react";
import { BranchFilter, LabelOptions } from "@/components/choices";
import { Page } from "@/components/page";
import { Button, FilterSelect, ListState, LoadMore, Panel, textLink } from "@/components/ui";
import { TripDialog } from "@/features/trips/trip-dialog";
import { TripTable } from "@/features/trips/trip-table";
import { useFilters } from "@/lib/filters";
import { useMe } from "@/lib/queries";
import { worksAt } from "@/lib/work";
import { branchNamesQuery, tripsQuery } from "@/lib/work-queries";

const HEADINGS = { in: "القادمة إلى الفرع", out: "الخارجة منه" };

export default function TripsPage() {
  const me = useMe();
  const [filters, setFilters] = useFilters(
    ...(["branchId", "heading", "status", "cost"] as const),
    ...(["fromBranchId", "toBranchId", "leftFrom", "leftTo"] as const),
  );
  const branchId = me.branchId === null ? filters.branchId : String(me.branchId);
  const shown = { ...filters, branchId };
  const query = useInfiniteQuery({ ...tripsQuery(shown), placeholderData: keepPreviousData });
  const trips = query.data?.pages.flatMap((page) => page.items) ?? [];
  const [adding, setAdding] = useState(false);
  /** جاء من تقرير كلفة النقل: من فرع إلى فرع، في أيام */
  const isFromReport = [filters.fromBranchId, filters.toBranchId, filters.leftFrom].some(Boolean);
  const names = useQuery({ ...branchNamesQuery, enabled: isFromReport }).data ?? [];
  const nameOf = (id: string) => names.find((one) => String(one.id) === id)?.name ?? "";
  return (
    <Page
      title="الرحلات"
      description="ما ينتقل بين الفروع، ومع أي سائق"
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
        {(can(me, "money.read") || can(me, "cash.approve")) && (
          <FilterSelect
            label="الكلفة"
            value={filters.cost}
            onChange={(event) => setFilters({ cost: event.target.value })}
          >
            <option value="">كل الكلف</option>
            <LabelOptions labels={TRIP_COSTS} />
          </FilterSelect>
        )}
      </div>
      {isFromReport && (
        <p className="text-muted">
          {[
            "رحلات انطلقت",
            filters.leftFrom && filters.leftTo && periodSaid(filters.leftFrom, filters.leftTo),
            filters.fromBranchId && `من ${nameOf(filters.fromBranchId)}`,
            filters.toBranchId && `إلى ${nameOf(filters.toBranchId)}`,
          ]
            .filter(Boolean)
            .join(" ")}
          .{" "}
          <button
            type="button"
            className={textLink}
            onClick={() =>
              setFilters({ fromBranchId: "", toBranchId: "", leftFrom: "", leftTo: "" })
            }
          >
            أظهر كل الرحلات
          </button>
        </p>
      )}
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
