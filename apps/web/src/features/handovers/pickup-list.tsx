"use client";

import {
  can,
  PICKUP_MISSES,
  PICKUP_VIEWS,
  type Pickup,
  type PickupView,
  pickupTimeText,
} from "@dahab/shared";
import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useState } from "react";
import { BranchFilter } from "@/components/choices";
import { Page } from "@/components/page";
import { SectionTabs } from "@/components/section-tabs";
import { Button, ListState, LoadMore, OpenLink, Panel, Table, Toggle } from "@/components/ui";
import { useFilters } from "@/lib/filters";
import { formatNumber, isoDate } from "@/lib/format";
import { STORE_TABS } from "@/lib/nav-tabs";
import { useMe } from "@/lib/queries";
import { worksAt } from "@/lib/work";
import { pickupsQuery } from "@/lib/work-queries";
import { PickupBadge } from "./handover-status";
import { AskPickupDialog, AssignDialog, CancelDialog, MoveDialog } from "./pickup-dialogs";
import { ValueChecks } from "./value-checks";

const VIEWS = Object.keys(PICKUP_VIEWS) as PickupView[];
const EMPTY: Record<PickupView, string> = {
  open: "لا تاجر ينتظر مندوباً الآن.",
  late: "لا طلب متأخر.",
  closed: "لم ينته طلب بعد.",
};
const DIALOGS = { assign: AssignDialog, move: MoveDialog, cancel: CancelDialog };
type Asked = keyof typeof DIALOGS;

/** من طلب مندوباً من التجار، ومن يذهب إليه. الأقرب موعداً أولاً */
export function PickupListPage() {
  const me = useMe();
  const [filters, setFilters] = useFilters("view", "branchId");
  const { branchId } = filters;
  const view = VIEWS.find((code) => code === filters.view) ?? "open";
  const query = useInfiniteQuery({
    ...pickupsQuery({ view, branchId }),
    placeholderData: keepPreviousData,
  });
  const pickups = query.data?.pages.flatMap((page) => page.items) ?? [];
  const [asking, setAsking] = useState(false);
  const [asked, setAsked] = useState<{ is: Asked; pickup: Pickup }>();
  const Asked = asked && DIALOGS[asked.is];
  const works = can(me, "shipments.store") || can(me, "couriers.supervise");
  return (
    <Page
      title="طلبات الاستلام"
      description="تجار ينتظرون مندوباً يأخذ شحناتهم"
      header={<SectionTabs label="شاشات العمليات" tabs={STORE_TABS} />}
      download={{ name: "pickups", filters: { view, branchId } }}
      actions={
        works &&
        can(me, "merchants.read") && (
          <Button onClick={() => setAsking(true)}>
            <Plus aria-hidden className="size-4" />
            طلب استلام
          </Button>
        )
      }
    >
      <ValueChecks branchId={branchId} />
      <div className="flex flex-wrap gap-2.5">
        {VIEWS.map((code) => (
          <Toggle key={code} pressed={code === view} onChange={() => setFilters({ view: code })}>
            {PICKUP_VIEWS[code]}
          </Toggle>
        ))}
        <BranchFilter value={branchId} onChange={(id) => setFilters({ branchId: id })} />
      </div>
      <Panel>
        {pickups.length > 0 && (
          <PickupTable pickups={pickups} onAsk={(is, pickup) => setAsked({ is, pickup })} />
        )}
        <ListState query={query} empty={pickups.length === 0} emptyText={EMPTY[view]} />
        <LoadMore query={query} />
      </Panel>
      {asking && <AskPickupDialog onClose={() => setAsking(false)} />}
      {asked && Asked && <Asked pickup={asked.pickup} onClose={() => setAsked(undefined)} />}
    </Page>
  );
}

function PickupTable({
  pickups,
  onAsk,
}: {
  pickups: Pickup[];
  onAsk: (is: Asked, pickup: Pickup) => void;
}) {
  const me = useMe();
  const today = isoDate();
  return (
    <Table head={["التاجر", "الموعد", "الشحنات", "المندوب", "الحال", ""]}>
      {pickups.map((pickup) => {
        const works =
          worksAt(me, pickup.branchId, "shipments.store") ||
          worksAt(me, pickup.branchId, "couriers.supervise");
        return (
          <tr key={pickup.id}>
            <td>
              <span className="font-semibold">
                {[pickup.merchantName, pickup.storeName].filter(Boolean).join("، ")}
              </span>
              <span className="block text-xs text-muted">
                <bdi dir="ltr">{pickup.merchantPhone}</bdi>
                {pickup.address && `، ${pickup.address}`}
              </span>
              {pickup.note && <span className="block text-xs text-muted">{pickup.note}</span>}
            </td>
            <td className="whitespace-nowrap">{pickupTimeText(pickup, today)}</td>
            <td className="tabular-nums">{formatNumber(pickup.count)}</td>
            <td>
              {pickup.courierName}
              {pickup.missed && pickup.courierName === null && (
                <span className="text-xs text-bad">زاره مندوب: {PICKUP_MISSES[pickup.missed]}</span>
              )}
            </td>
            <td>
              <PickupBadge pickup={pickup} />
            </td>
            <td className="text-end">
              {pickup.endedAt === null && works ? (
                <span className="inline-flex justify-end gap-1 max-sm:flex-wrap">
                  <Button variant="secondary" onClick={() => onAsk("assign", pickup)}>
                    {pickup.courierId ? "غيّر المندوب" : "أسند مندوباً"}
                  </Button>
                  <Button variant="quiet" onClick={() => onAsk("move", pickup)}>
                    الموعد
                  </Button>
                  <Button variant="quiet" onClick={() => onAsk("cancel", pickup)}>
                    إلغاء
                  </Button>
                </span>
              ) : (
                pickup.handoverId && (
                  <OpenLink
                    href={`/handovers/${pickup.handoverId}`}
                    label={`فتح الكشف ${pickup.handoverId}`}
                  />
                )
              )}
            </td>
          </tr>
        );
      })}
    </Table>
  );
}
