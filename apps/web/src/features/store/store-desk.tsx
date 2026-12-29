"use client";

import type { StoreWorkItem } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { ClipboardList, PackageCheck, ScanBarcode, Truck } from "lucide-react";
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
import { ALL_WORK, matchingWork, WorkFilter, type WorkView } from "./work-filter";
import {
  detailOf,
  isIncoming,
  isMorning,
  isReady,
  needsReview,
  needsTrip,
  stepOf,
  titleOf,
} from "./work-items";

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
  const [text, setText] = useState("");
  const [view, setView] = useState<WorkView>(ALL_WORK);
  // عند البحث تظهر المهمة المقترحة مع نتائج جهتها، ولا يختفي شيء من القائمة
  const filtering = view !== ALL_WORK || text.trim() !== "";
  const next = canScan && !filtering ? nextOf(items) : undefined;
  const nextAction =
    next && needsReview(next) ? "راجع الرحلة" : next && needsTrip(next) ? "افتح رحلة" : "ابدأ";
  const ActionIcon = nextAction === "ابدأ" ? ScanBarcode : Truck;
  const matches = matchingWork(items, text);
  const others = filtering ? matches.filter(view.matches) : items.filter((item) => item !== next);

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
      {query.data && (items.length > 1 || filtering) && (
        <WorkFilter items={matches} text={text} setText={setText} view={view} setView={setView} />
      )}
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
              aria-label={`${nextAction}: ${titleOf(next)}`}
              onClick={() => open(next)}
            >
              <ActionIcon aria-hidden className="size-6" />
              {nextAction}
            </Button>
          }
        />
      )}
      <FormError error={scan.error} />
      <WaitingTransfers branchId={id} />
      <WaitingChanges branchId={id} />
      {query.data ? (
        filtering && !others.length ? (
          <Panel className="flex flex-wrap items-center justify-between gap-3 p-4">
            <p role="status">لا توجد أعمال مسح تطابق البحث والتصفية.</p>
            <Button
              variant="secondary"
              onClick={() => {
                setText("");
                setView(ALL_WORK);
              }}
            >
              اعرض كل الأعمال
            </Button>
          </Panel>
        ) : (
          <div className="grid items-start gap-4.5 lg:grid-cols-2">
            {(["incoming", "outgoing"] as const).map((direction) => {
              const rows = others.filter((item) => isIncoming(item) === (direction === "incoming"));
              if (filtering && !rows.length) return null;
              return <StoreColumn key={direction} direction={direction} items={rows} {...column} />;
            })}
          </div>
        )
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
      label={`أعمال تنتظر الإجراء من أصل ${formatNumber(items.length)} متاحة`}
      figures={[
        { label: "في المخزن", value: formatNumber(inStore) },
        { label: "متأخر عن موعده", value: formatNumber(late), isAlert: late > 0 },
      ]}
    />
  );
}
