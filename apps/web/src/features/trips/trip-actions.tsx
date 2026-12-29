"use client";

import type { TripDetail } from "@dahab/shared";
import { ScanBarcode, Truck } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button, Dialog, FormActions, FormError, fieldErrors, TextArea } from "@/components/ui";
import type { useStartScan } from "@/features/scan/use-start-scan";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { formatNumber } from "@/lib/format";
import { useMe, useSave } from "@/lib/queries";
import { worksAt } from "@/lib/work";

type Props = { scan: ReturnType<typeof useStartScan>; trip: TripDetail; refreshing: boolean };

/** التحميل والانطلاق عند المصدر، والاستلام والمطابقة عند الوجهة. */
export function TripActions({ trip, refreshing, scan }: Props) {
  const me = useMe();
  const loading = trip.status === "loading";
  if (me.scope !== "branch" || (!loading && trip.status !== "on_road" && trip.status !== "arrived"))
    return null;
  const branchId = loading ? trip.fromBranchId : trip.toBranchId;
  if (!worksAt(me, branchId, "shipments.store")) return null;
  return <Actions scan={scan} trip={trip} refreshing={refreshing} branchId={branchId} />;
}

function Actions({ trip, refreshing, branchId, scan }: Props & { branchId: number }) {
  const loading = trip.status === "loading";
  const remaining = trip.loaded - trip.arrived;
  const empty = trip.loaded === 0;
  const needsNote = loading ? empty : remaining > 0;
  const path = loading ? (empty ? "cancel" : "leave") : "close";

  const save = useSave((note: string | null) =>
    api(`/trips/${trip.id}/${path}`, {
      method: "POST",
      ...(path !== "leave" && { body: { note } }),
    }),
  );
  const [confirming, setConfirming] = useState<TripDetail>();
  if (confirming && confirming !== trip) setConfirming(undefined);
  const lock = useRef(false);
  const [scanning, setScanning] = useState(false);
  useEffect(() => {
    if (scan.error) lock.current = false;
  }, [scan.error]);
  const scanningNow = scanning && !scan.error;
  const busy = refreshing || scan.isPending || scanningNow || save.isPending || save.isSuccess;
  function begin() {
    if (lock.current || busy) return;
    lock.current = true;
    setScanning(true);
    scan.start({ kind: loading ? "load" : "arrive", branchId, tripId: trip.id });
  }
  function submit(note: string | null) {
    if (lock.current || busy || (needsNote && !note)) return;
    lock.current = true;
    setScanning(false);
    save.mutate(note, {
      onError: () => {
        lock.current = false;
      },
      onSuccess: () => setConfirming(undefined),
    });
  }
  const label = loading ? "ألغِ الرحلة" : `أبلّغ عن ${formatNumber(remaining)} وأغلق الرحلة`;
  return (
    <div className="flex flex-wrap items-center gap-3">
      {(loading || remaining > 0) && (
        <Button
          size="main"
          variant={loading && !empty ? "secondary" : "gold"}
          disabled={busy}
          busy={scanningNow}
          onClick={begin}
        >
          <ScanBarcode aria-hidden className="size-6" />
          {loading
            ? empty
              ? "ابدأ التحميل"
              : "أكمل التحميل"
            : `امسح ما وصل، بقيت ${formatNumber(remaining)}`}
        </Button>
      )}
      {needsNote ? (
        <Button
          variant={loading ? "quiet" : "secondary"}
          disabled={busy}
          onClick={() => setConfirming(trip)}
        >
          {loading ? "إلغاء الرحلة" : "أغلقها والباقي ناقص"}
        </Button>
      ) : (
        <Button
          size="main"
          variant="gold"
          disabled={busy}
          busy={save.isPending}
          onClick={() => submit(null)}
        >
          {loading && <Truck aria-hidden className="size-6" />}
          {loading ? `انطلقت، ومعها ${formatNumber(trip.loaded)}` : "وصلت كلها، أغلق الرحلة"}
        </Button>
      )}
      {!confirming && <FormError error={scanning ? scan.error : save.error} />}
      {confirming && needsNote && (
        <Dialog
          title={loading ? "إلغاء الرحلة" : `لم تصل ${formatNumber(remaining)}`}
          {...(!loading && {
            description: `تبقى على ذمة ${trip.driverName}، وتُفتح لكل واحدة قضية فقدان`,
          })}
          onClose={() => {
            if (!save.isPending) setConfirming(undefined);
          }}
        >
          <form
            className="grid gap-4"
            onSubmit={(event) => submit(formObject(event).note?.trim() ?? null)}
          >
            <TextArea
              label={loading ? "السبب" : "ما تعرفه عنها"}
              name="note"
              required
              maxLength={400}
              error={fieldErrors(save.error).note}
            />
            <FormActions
              label={label}
              save={save}
              disabled={busy}
              {...(!busy && { onCancel: () => setConfirming(undefined) })}
            />
          </form>
        </Dialog>
      )}
    </div>
  );
}
