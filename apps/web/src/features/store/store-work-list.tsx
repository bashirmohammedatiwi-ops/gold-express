"use client";

import type { StoreWorkItem } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import clsx from "clsx";
import { ChevronLeft, ScanBarcode } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, Dot, FormError, ListState, Panel, Toggle } from "@/components/ui";
import { useStartScan } from "@/features/scan/use-start-scan";
import { TripDialog } from "@/features/trips/trip-dialog";
import { useMe } from "@/lib/queries";
import { worksAt } from "@/lib/work";
import { storeWorkQuery } from "@/lib/work-queries";
import { detailOf, dotOf, isMorning, isReady, stepOf, titleOf } from "./work-items";

/** كل ما ينتظر المسح الآن بترتيب عمله. الزر الذهبي يفتح التالي منه، والضغط على سطر يفتحه */
export function StoreWorkList({ branchId }: { branchId: number }) {
  const router = useRouter();
  const canScan = worksAt(useMe(), branchId, "shipments.store");
  const query = useQuery(storeWorkQuery(branchId));
  const scan = useStartScan("/store");
  const [morning, setMorning] = useState(false);
  const [tripTo, setTripTo] = useState<number>();
  const items = (query.data ?? []).filter((item) => isMorning(item) === morning);
  const next = items.find(isReady) ?? items[0];

  const open = (item: StoreWorkItem) => {
    const step = stepOf(item, branchId);
    if (step.is === "scan") scan.start(step.body, step.back);
    else if (step.is === "open") router.push(step.href);
    else setTripTo(step.toBranchId);
  };
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2.5">
          <Toggle pressed={!morning} onChange={() => setMorning(false)}>
            الآن
          </Toggle>
          <Toggle pressed={morning} onChange={() => setMorning(true)}>
            خروج المندوبين
          </Toggle>
        </div>
        {canScan && next && (
          <Button
            variant="gold"
            size="main"
            busy={scan.isPending}
            onClick={() => open(next)}
            className="max-sm:w-full"
          >
            <ScanBarcode aria-hidden className="size-6" />
            {titleOf(next)}
          </Button>
        )}
      </div>
      <FormError error={scan.error} />
      <Panel>
        <ul className="divide-y divide-line px-5">
          {items.map((item) => (
            <li
              key={`${item.kind}-${item.subjectId ?? item.toBranchId}`}
              className={clsx(
                canScan && item === next && "-mx-2.5 rounded-control bg-gold-wash px-2.5",
              )}
            >
              <button
                type="button"
                disabled={!canScan || scan.isPending}
                onClick={() => open(item)}
                className={clsx(
                  "flex min-h-19 w-full items-center gap-4 py-3 text-start",
                  canScan && "hover:text-link",
                )}
              >
                <Dot tone={dotOf(item)} />
                <span className="min-w-0 flex-1">
                  <span className="block text-lg font-semibold">{titleOf(item)}</span>
                  <span className={clsx(item.isLate ? "text-bad" : "text-muted")}>
                    {detailOf(item)}
                  </span>
                </span>
                {canScan && <ChevronLeft aria-hidden className="size-5 text-muted" />}
              </button>
            </li>
          ))}
        </ul>
        <ListState
          query={query}
          empty={items.length === 0}
          emptyText={morning ? "لا شيء موزع على المندوبين بعد." : "لا شيء ينتظر المسح الآن."}
        />
      </Panel>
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
