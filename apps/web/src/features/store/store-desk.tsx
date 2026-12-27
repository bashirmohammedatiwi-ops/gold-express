"use client";

import type { StoreWorkItem } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { ClipboardList, PackageCheck, ScanBarcode } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Page } from "@/components/page";
import { Button, Callout, FormError, Headline, ListState, Panel } from "@/components/ui";
import type { WorkBranch } from "@/components/with-branch";
import { StoreCarriers } from "@/features/carriers/store-carriers";
import { WaitingChanges } from "@/features/changes/waiting-changes";
import { useStartScan } from "@/features/scan/use-start-scan";
import { WaitingTransfers } from "@/features/transfers/waiting-transfers";
import { TripDialog } from "@/features/trips/trip-dialog";
import { formatNumber } from "@/lib/format";
import { useMe } from "@/lib/queries";
import { worksAt } from "@/lib/work";
import { storeWorkQuery } from "@/lib/work-queries";
import { StoreColumn } from "./store-column";
import { detailOf, isIncoming, isMorning, isReady, stepOf, titleOf } from "./work-items";

/** أول ما يُمسح: عمل الآن قبل خروج المندوبين، وما حان قبل ما لم يحن */
const nextOf = (items: StoreWorkItem[]) =>
  items.find((item) => isReady(item) && !isMorning(item)) ?? items.find(isReady);

/** عمل المخزن: أول ما يُمسح بزره، ثم الوارد والخارج، ثم الجرد */
export function StoreDesk({ branch: { id, name, back } }: { branch: WorkBranch }) {
  const router = useRouter();
  const canScan = worksAt(useMe(), id, "shipments.store");
  const query = useQuery(storeWorkQuery(id));
  const scan = useStartScan("/store");
  const [tripTo, setTripTo] = useState<number>();
  const all = query.data ?? [];
  const items = all.filter(({ kind }) => kind !== "stocktake");
  const stocktake = all.find(({ kind }) => kind === "stocktake");
  const next = canScan ? nextOf(items) : undefined;
  const others = items.filter((item) => item !== next);

  const open = (item: StoreWorkItem) => {
    const step = stepOf(item, id);
    if (step.is === "scan") scan.start(step.body, step.back);
    else if (step.is === "open") router.push(step.href);
    else setTripTo(step.toBranchId);
  };
  const column = { onOpen: canScan ? open : undefined, isBusy: scan.isPending };
  return (
    <Page
      title="عمل المخزن"
      description={name}
      {...(back && { back })}
      download={{ name: "store-work", filters: { branchId: id } }}
      header={query.data && <Totals items={items} inStore={stocktake?.waiting ?? 0} />}
    >
      {next && (
        <Callout
          icon={PackageCheck}
          title={`ابدأ بهذا: ${titleOf(next)}`}
          detail={detailOf(next)}
          actions={
            <Button
              variant="gold"
              size="main"
              busy={scan.isPending}
              aria-label={`ابدأ: ${titleOf(next)}`}
              onClick={() => open(next)}
            >
              <ScanBarcode aria-hidden className="size-6" />
              ابدأ
            </Button>
          }
        />
      )}
      <FormError error={scan.error} />
      <WaitingTransfers branchId={id} />
      <WaitingChanges branchId={id} />
      {query.data ? (
        <div className="grid items-start gap-4.5 lg:grid-cols-2">
          <StoreColumn title="الوارد" items={others.filter(isIncoming)} {...column} />
          <StoreColumn
            title="الخارج"
            items={others.filter((item) => !isIncoming(item))}
            {...column}
          />
        </div>
      ) : (
        <Panel>
          <ListState query={query} empty={false} emptyText="" />
        </Panel>
      )}
      <StoreCarriers branchId={id} />
      {stocktake && canScan && (
        <Button
          variant="secondary"
          size="main"
          busy={scan.isPending}
          onClick={() => open(stocktake)}
        >
          <ClipboardList aria-hidden className="size-6" />
          {titleOf(stocktake)}
        </Button>
      )}
      {tripTo !== undefined && (
        <TripDialog fromBranchId={id} toBranchId={tripTo} onClose={() => setTripTo(undefined)} />
      )}
    </Page>
  );
}

function Totals({ items, inStore }: { items: StoreWorkItem[]; inStore: number }) {
  const late = items.filter(({ isLate }) => isLate).length;
  return (
    <Headline
      value={formatNumber(items.filter(({ waiting, done }) => waiting + done > 0).length)}
      label="أعمال تنتظر المسح"
      figures={[
        { label: "في المخزن", value: formatNumber(inStore) },
        { label: "متأخر عن موعده", value: formatNumber(late), isAlert: late > 0 },
      ]}
    />
  );
}
