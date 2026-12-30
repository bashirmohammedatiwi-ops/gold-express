"use client";

import { useQuery } from "@tanstack/react-query";
import { use } from "react";
import { Page } from "@/components/page";
import { ListState, Notice, Panel } from "@/components/ui";
import { useStartScan } from "@/features/scan/use-start-scan";
import { ManifestPanel } from "@/features/trips/manifest-panel";
import { TripActions } from "@/features/trips/trip-actions";
import { TripCostPanel } from "@/features/trips/trip-cost";
import { TripFigures } from "@/features/trips/trip-figures";
import { useTripScope, validTripId } from "@/features/trips/trip-scope";
import { TripBadge } from "@/features/trips/trip-status";
import { tripQuery } from "@/lib/work-queries";

const BACK = { href: "/trips", label: "رجوع إلى الرحلات" };

export default function TripPage({ params }: { params: Promise<{ id: string }> }) {
  const raw = use(params).id;
  const id = validTripId(raw) ? Number(raw) : 0;
  const { me, scope, allowed, costs } = useTripScope();
  return (
    <TripScreen key={JSON.stringify([scope, id])} id={id} access={{ me, scope, allowed, costs }} />
  );
}

// يبقى طلب المسح مرتبطاً بالرحلة حتى لو فشل تحديث تفاصيلها بعد فتح الجلسة.
function TripScreen({ id, access }: { id: number; access: ReturnType<typeof useTripScope> }) {
  const { me, scope, allowed, costs } = access;
  const scan = useStartScan(`/trips/${id}`);
  const base = tripQuery(id);
  const query = useQuery({
    ...base,
    queryKey: [...base.queryKey, scope],
    enabled: allowed && !!id,
    refetchOnMount: "always",
    retry: false,
  });
  const trip =
    query.isSuccess && query.isFetchedAfterMount && !query.isPaused && !query.isPlaceholderData
      ? query.data
      : undefined;
  if (
    !allowed ||
    !id ||
    (trip &&
      (trip.id !== id ||
        (me.scope === "branch" &&
          me.branchId !== trip.fromBranchId &&
          me.branchId !== trip.toBranchId)))
  )
    return (
      <Page title="الرحلات" back={BACK}>
        <Notice tone="warn">
          <p role="alert">{!id ? "رقم الرحلة غير صالح." : "الرحلة غير متاحة في نطاق عملك."}</p>
        </Notice>
      </Page>
    );
  if (!trip) {
    return (
      <Page title={`رحلة ${id}`} back={BACK}>
        <Panel>
          {query.isPaused ? (
            <p role="status" className="p-4">
              بانتظار الاتصال لتحديث الرحلة.
            </p>
          ) : (
            <ListState
              query={{ isPending: !query.isError, error: query.error, refetch: query.refetch }}
              empty={false}
              emptyText=""
            />
          )}
        </Panel>
      </Page>
    );
  }
  return (
    <Page
      title={`من ${trip.fromBranchName} إلى ${trip.toBranchName}`}
      back={BACK}
      description={
        <>
          رحلة {trip.id} مع {trip.driverName}
          {trip.vehicle && `، ${trip.vehicle}`}
          {trip.haulerName && `، تحملها ${trip.haulerName}`} <TripBadge trip={trip} />
        </>
      }
      download={{ name: "trip", filters: { id } }}
      header={<TripFigures trip={trip} />}
    >
      <TripActions
        scan={scan}
        key={`${scope}:${id}:${trip.status}`}
        trip={trip}
        refreshing={query.isFetching}
      />
      {trip.note && <Notice tone={trip.missing > 0 ? "bad" : "neutral"}>{trip.note}</Notice>}
      {costs && trip.cost && trip.leftAt && (
        <TripCostPanel key={JSON.stringify([scope, id, trip.cost])} trip={trip} cost={trip.cost} />
      )}
      <ManifestPanel
        key={`${scope}:${id}`}
        shipments={trip.shipments}
        isArriving={trip.status === "arrived"}
      />
    </Page>
  );
}
