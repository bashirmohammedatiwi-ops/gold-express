"use client";

import type { ReturnGroup } from "@dahab/shared";
import { ScanBarcode, Truck, Undo2 } from "lucide-react";
import { useState } from "react";
import { Button, Callout, FormError } from "@/components/ui";
import { useStartScan } from "@/features/scan/use-start-scan";
import { detailOf, stepOf, titleOf } from "@/features/store/work-items";
import { TripDialog } from "@/features/trips/trip-dialog";

/** الخطوة التالية للراجع: مسحه إلى تاجره أو إلى رحلة فرعه، وإن لم تكن له رحلة تُفتح */
export function ReturnNext({ group, branchId }: { group: ReturnGroup; branchId: number }) {
  const scan = useStartScan("/returns");
  const [tripTo, setTripTo] = useState<number>();
  const item = { ...group, done: 0 };
  const step = stepOf(item, branchId);
  const isNewTrip = step.is === "new_trip";
  const Icon = isNewTrip ? Truck : ScanBarcode;
  return (
    <>
      <Callout
        icon={Undo2}
        title={titleOf(item)}
        detail={detailOf(item)}
        actions={
          <Button
            variant="gold"
            size="main"
            busy={scan.isPending}
            onClick={() => {
              if (step.is === "scan") scan.start(step.body, step.back);
              else if (step.is === "new_trip") setTripTo(step.toBranchId);
            }}
          >
            <Icon aria-hidden className="size-6" />
            {isNewTrip ? "افتح رحلة" : "ابدأ المسح"}
          </Button>
        }
      />
      <FormError error={scan.error} />
      {tripTo !== undefined && (
        <TripDialog
          fromBranchId={branchId}
          toBranchId={tripTo}
          onClose={() => setTripTo(undefined)}
        />
      )}
    </>
  );
}
