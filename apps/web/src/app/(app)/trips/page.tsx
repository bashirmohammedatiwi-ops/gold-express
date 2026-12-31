"use client";

import { can, periodSaid, TRIP_COSTS, TRIP_STATUS_LABELS, type Trip } from "@dahab/shared";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useState, useTransition } from "react";
import { LabelOptions, NamedOptions } from "@/components/choices";
import { Page } from "@/components/page";
import { PhoneFilters } from "@/components/phone-filters";
import {
  Button,
  FilterDate,
  FilterSelect,
  ListState,
  LoadMore,
  Notice,
  Panel,
  textLink,
} from "@/components/ui";
import { TripDialog } from "@/features/trips/trip-dialog";
import { tripDay, useTripScope, validTripId } from "@/features/trips/trip-scope";
import { TripTable } from "@/features/trips/trip-table";
import { useFilters } from "@/lib/filters";
import { formatNumber, namedDay } from "@/lib/format";
import { branchesQuery } from "@/lib/queries";
import { branchNamesQuery, tripsQuery } from "@/lib/work-queries";

const HEADINGS = { in: "القادمة إلى الفرع", out: "الخارجة منه" };
const EMPTY = {
  branchId: "",
  heading: "",
  status: "",
  cost: "",
  fromBranchId: "",
  toBranchId: "",
  leftFrom: "",
  leftTo: "",
};

export default function TripsPage() {
  const { me, scope, allowed, costs } = useTripScope();
  const [filters, setFilters] = useFilters(
    "branchId",
    "heading",
    "status",
    "cost",
    "fromBranchId",
    "toBranchId",
    "leftFrom",
    "leftTo",
  );
  const [changing, transition] = useTransition();
  const update = (patch: Partial<typeof filters>) => transition(() => setFilters(patch));
  const own = me.scope === "branch";
  const multi = allowed && !own && can(me, "branches.read");
  const branches = useQuery({
    ...branchesQuery,
    queryKey: ["branches", "trips", scope],
    enabled: multi,
    retry: false,
  });
  const choices =
    multi && branches.isSuccess
      ? branches.data.filter((b) => me.scope === "company" || me.regionId === b.regionId)
      : [];
  const branchId = own ? String(me.branchId) : filters.branchId;
  const waiting = multi && !!branchId && branches.isPending;
  const { heading, status, cost, fromBranchId, toBranchId } = filters;
  const from = tripDay(filters.leftFrom),
    to = tripDay(filters.leftTo);
  const error =
    from === null || to === null || (from && to && from > to)
      ? "تحقّق من تاريخَي الانطلاق وترتيبهما."
      : [filters.branchId, fromBranchId, toBranchId].some((id) => id && !validTripId(id)) ||
          (filters.branchId &&
            (own
              ? filters.branchId !== branchId
              : !waiting && !choices.some((b) => String(b.id) === branchId)))
        ? "الفرع المحدد غير متاح في نطاق عملك."
        : cost && !costs
          ? "تصفية الكلفة غير متاحة لدورك."
          : (status && !Object.hasOwn(TRIP_STATUS_LABELS, status)) ||
              (cost && !Object.hasOwn(TRIP_COSTS, cost)) ||
              (heading && (!branchId || !Object.hasOwn(HEADINGS, heading)))
            ? "اختيار الرحلات في الرابط غير صالح."
            : undefined;
  const enabled = allowed && !changing && !waiting && !error;
  const shown = {
    ...filters,
    branchId,
    leftFrom: from ?? "",
    leftTo: to ?? "",
    cost: costs ? cost : "",
  };
  const base = tripsQuery(shown);
  const query = useInfiniteQuery({
    ...base,
    queryKey: [...base.queryKey, scope],
    enabled,
    retry: false,
    refetchOnMount: "always",
    staleTime: 0,
  });
  const visible =
    enabled &&
    query.isSuccess &&
    !query.isPaused &&
    !query.isPlaceholderData &&
    query.isFetchedAfterMount;
  const trips = visible
    ? query.data.pages
        .flatMap((p) => p.items)
        .filter(
          (t) =>
            !branchId ||
            (heading !== "in" && String(t.fromBranchId) === branchId) ||
            (heading !== "out" && String(t.toBranchId) === branchId),
        )
    : [];
  const report = !!(fromBranchId || toBranchId);
  const names = useQuery({ ...branchNamesQuery, enabled: enabled && report, retry: false });
  const nameOf = (id: string) =>
    (names.isSuccess ? names.data.find((one) => String(one.id) === id)?.name : null) ??
    `فرع رقم ${id}`;
  const [adding, setAdding] = useState<string>();
  const dialogKey = JSON.stringify([scope, filters]);
  const mayAdd =
    own &&
    can(me, "shipments.store") &&
    (can(me, "branches.read") || can(me, "couriers.witness") || can(me, "couriers.supervise"));
  if (adding && (adding !== dialogKey || !mayAdd || !enabled)) setAdding(undefined);
  if (!allowed)
    return (
      <Page title="الرحلات">
        <Notice tone="warn">قراءة الرحلات غير متاحة في نطاق عملك.</Notice>
      </Page>
    );
  return (
    <Page
      title="الرحلات"
      {...(visible && trips.length > 0 && { download: { name: "trips", filters: shown } })}
      actions={
        mayAdd &&
        enabled && (
          <Button onClick={() => setAdding(dialogKey)}>
            <Plus aria-hidden className="size-4" />
            رحلة جديدة
          </Button>
        )
      }
    >
      <div className="flex min-w-0 flex-wrap items-center gap-2.5">
        {multi && choices.length > 0 && (
          <FilterSelect
            label="الفرع"
            value={branchId}
            onChange={(e) => update({ branchId: e.target.value, heading: "" })}
          >
            <option value="">كل الفروع</option>
            {branchId && !choices.some((b) => String(b.id) === branchId) && (
              <option value={branchId} disabled>
                خارج القائمة
              </option>
            )}
            <NamedOptions items={choices} />
          </FilterSelect>
        )}
        {branchId && (
          <FilterSelect
            label="الاتجاه"
            value={heading}
            onChange={(e) => update({ heading: e.target.value })}
          >
            <option value="">القادمة والخارجة</option>
            <LabelOptions labels={HEADINGS} />
          </FilterSelect>
        )}
        <PhoneFilters chosen={[status, cost, filters.leftFrom, filters.leftTo]}>
          <FilterSelect
            label="الحالة"
            value={status}
            onChange={(e) => update({ status: e.target.value })}
          >
            <option value="">كل الحالات</option>
            <LabelOptions labels={TRIP_STATUS_LABELS} />
          </FilterSelect>
          {costs && (
            <FilterSelect
              label="الكلفة"
              value={cost}
              onChange={(e) => update({ cost: e.target.value })}
            >
              <option value="">كل الكلف</option>
              <LabelOptions labels={TRIP_COSTS} />
            </FilterSelect>
          )}
          <FilterDate
            label="من يوم الانطلاق"
            value={from ?? ""}
            onChange={(e) => update({ leftFrom: e.target.value })}
          />
          <FilterDate
            label="إلى يوم الانطلاق"
            value={to ?? ""}
            onChange={(e) => update({ leftTo: e.target.value })}
          />
        </PhoneFilters>
        {Object.values(filters).some(Boolean) && (
          <Button variant="quiet" onClick={() => update(EMPTY)}>
            مسح التصفية
          </Button>
        )}
      </div>
      {multi && branches.isError && (
        <Notice tone="warn">
          تعذّر تحديث دليل الفروع.{" "}
          <Button variant="secondary" onClick={() => void branches.refetch()}>
            أعد تحميل الفروع
          </Button>
        </Notice>
      )}
      {enabled && (report || from || to) && (
        <p className="text-muted">
          {[
            "رحلات انطلقت",
            from && to
              ? periodSaid(from, to)
              : from
                ? `من ${namedDay(from)}`
                : to
                  ? `حتى ${namedDay(to)}`
                  : "",
            fromBranchId && `من ${nameOf(fromBranchId)}`,
            toBranchId && `إلى ${nameOf(toBranchId)}`,
          ]
            .filter(Boolean)
            .join(" ")}
          .{" "}
          <button
            type="button"
            className={textLink}
            onClick={() => update({ fromBranchId: "", toBranchId: "", leftFrom: "", leftTo: "" })}
          >
            أظهر كل الرحلات
          </button>
        </p>
      )}
      {error ? (
        <Notice tone="warn">
          <span role="alert">{error}</span>
        </Notice>
      ) : !enabled || query.isPaused ? (
        <p role="status">
          {query.isPaused ? "بانتظار الاتصال لتحديث الرحلات." : "جارٍ تحديث الاختيار…"}
        </p>
      ) : (
        <Panel>
          {trips.length > 0 && (
            <>
              <LoadedTrips trips={trips} />
              <TripTable trips={trips} showCosts={costs} />
            </>
          )}
          <ListState
            query={{
              isPending: !visible && !query.isError,
              error: query.error,
              refetch: query.refetch,
            }}
            empty={trips.length === 0}
            emptyText="لا توجد رحلات هنا."
          />
          {visible && (!query.isFetching || query.isFetchingNextPage) && <LoadMore query={query} />}
        </Panel>
      )}
      {adding === dialogKey && mayAdd && me.branchId !== null && (
        <TripDialog fromBranchId={me.branchId} onClose={() => setAdding(undefined)} />
      )}
    </Page>
  );
}

/** ما يحتاج نظراً مما أمامه. بلا متأخرة ولا ناقصة لا سطر، فالجدول يقول الباقي */
function LoadedTrips({ trips }: { trips: Trip[] }) {
  const late = trips.filter((trip) => trip.isLate).length;
  const missing = trips.reduce((sum, trip) => sum + trip.missing, 0);
  if (late === 0 && missing === 0) return null;
  return (
    <p role="status" className="px-4 py-3 text-sm">
      {[
        late > 0 && `متأخرة: ${formatNumber(late)}`,
        missing > 0 && `شحنات ناقصة: ${formatNumber(missing)}`,
      ]
        .filter(Boolean)
        .join("، ")}
      <span className="text-muted"> في الرحلات المعروضة</span>
    </p>
  );
}
