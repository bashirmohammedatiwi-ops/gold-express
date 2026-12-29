"use client";

import { useQuery } from "@tanstack/react-query";
import { use } from "react";
import { Page } from "@/components/page";
import { ListState, Notice, Panel } from "@/components/ui";
import { ManifestPanel } from "@/features/trips/manifest-panel";
import { TripActions } from "@/features/trips/trip-actions";
import { TripFigures } from "@/features/trips/trip-figures";
import { TripBadge } from "@/features/trips/trip-status";
import { tripQuery } from "@/lib/work-queries";

const BACK = { href: "/trips", label: "رجوع إلى الرحلات" };

export default function TripPage({ params }: { params: Promise<{ id: string }> }) {
  const id = Number(use(params).id);
  const query = useQuery(tripQuery(id));
  const { data: trip } = query;
  if (!trip) {
    return (
      <Page title={`رحلة ${id}`} back={BACK}>
        <Panel>
          <ListState query={query} empty={false} emptyText="" />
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
          {trip.vehicle && `، ${trip.vehicle}`} <TripBadge trip={trip} />
        </>
      }
      download={{ name: "trip", filters: { id } }}
      header={<TripFigures trip={trip} />}
    >
      <TripActions trip={trip} />
      {trip.note && <Notice tone={trip.missing > 0 ? "bad" : "neutral"}>{trip.note}</Notice>}
      <ManifestPanel shipments={trip.shipments} isArriving={trip.status === "arrived"} />
    </Page>
  );
}
