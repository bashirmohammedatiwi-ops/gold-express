"use client";

import type { TripDetail } from "@dahab/shared";
import { ScanBarcode, Truck } from "lucide-react";
import { useState } from "react";
import { NoteDialog } from "@/components/note-dialog";
import { Button, FormError } from "@/components/ui";
import { useStartScan } from "@/features/scan/use-start-scan";
import { api } from "@/lib/api";
import { formatNumber } from "@/lib/format";
import { useMe, useSave } from "@/lib/queries";
import { worksAt } from "@/lib/work";

/** ما بقي على الرحلة، والذهبي منه هو الخطوة التالية */
export function TripActions({ trip }: { trip: TripDetail }) {
  const me = useMe();
  if (trip.status === "loading" && worksAt(me, trip.fromBranchId, "shipments.store")) {
    return <Loading trip={trip} />;
  }
  if (
    (trip.status === "on_road" || trip.status === "arrived") &&
    worksAt(me, trip.toBranchId, "shipments.store")
  ) {
    return <Arriving trip={trip} />;
  }
  return null;
}

function Loading({ trip }: { trip: TripDetail }) {
  const scan = useStartScan(`/trips/${trip.id}`);
  const leave = useSave(() => api(`/trips/${trip.id}/leave`, { method: "POST" }));
  const [cancelling, setCancelling] = useState(false);
  const isEmpty = trip.loaded === 0;
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button
        size="main"
        variant={isEmpty ? "gold" : "secondary"}
        busy={scan.isPending}
        onClick={() => scan.start({ kind: "load", branchId: trip.fromBranchId, tripId: trip.id })}
      >
        <ScanBarcode aria-hidden className="size-6" />
        {isEmpty ? "ابدأ التحميل" : "أكمل التحميل"}
      </Button>
      {isEmpty ? (
        <Button variant="quiet" onClick={() => setCancelling(true)}>
          إلغاء الرحلة
        </Button>
      ) : (
        <Button
          size="main"
          variant="gold"
          busy={leave.isPending}
          onClick={() => leave.mutate(undefined)}
        >
          <Truck aria-hidden className="size-6" />
          انطلقت، ومعها {formatNumber(trip.loaded)}
        </Button>
      )}
      <FormError error={scan.error ?? leave.error} />
      {cancelling && (
        <NoteDialog
          path={`/trips/${trip.id}/cancel`}
          title="إلغاء الرحلة"
          label="السبب"
          action="ألغِ الرحلة"
          onClose={() => setCancelling(false)}
        />
      )}
    </div>
  );
}

function Arriving({ trip }: { trip: TripDetail }) {
  const scan = useStartScan(`/trips/${trip.id}`);
  const close = useSave(() =>
    api(`/trips/${trip.id}/close`, { method: "POST", body: { note: null } }),
  );
  const [reporting, setReporting] = useState(false);
  const left = trip.loaded - trip.arrived;
  const isComplete = left === 0;
  return (
    <div className="flex flex-wrap items-center gap-3">
      {!isComplete && (
        <Button
          size="main"
          variant="gold"
          busy={scan.isPending}
          onClick={() => scan.start({ kind: "arrive", branchId: trip.toBranchId, tripId: trip.id })}
        >
          <ScanBarcode aria-hidden className="size-6" />
          امسح ما وصل، بقيت {formatNumber(left)}
        </Button>
      )}
      <Button
        size="main"
        variant={isComplete ? "gold" : "secondary"}
        busy={close.isPending}
        onClick={() => (isComplete ? close.mutate(undefined) : setReporting(true))}
      >
        {isComplete ? "وصلت كلها، أغلق الرحلة" : "أغلقها والباقي ناقص"}
      </Button>
      <FormError error={scan.error ?? close.error} />
      {reporting && (
        <NoteDialog
          path={`/trips/${trip.id}/close`}
          title={`لم تصل ${formatNumber(left)}`}
          description={`تبقى على ذمة ${trip.driverName}، وتُفتح لكل واحدة قضية فقدان`}
          label="ما تعرفه عنها"
          action={`أبلّغ عن ${formatNumber(left)} وأغلق الرحلة`}
          onClose={() => setReporting(false)}
        />
      )}
    </div>
  );
}
