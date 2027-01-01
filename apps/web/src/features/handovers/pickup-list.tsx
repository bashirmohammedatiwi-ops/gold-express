"use client";

import { can, PICKUP_VIEWS, type PickupView } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useState } from "react";
import { NamedOptions } from "@/components/choices";
import { Page } from "@/components/page";
import { Button, FilterSelect, ListState, Notice, Panel, Toggle } from "@/components/ui";
import { useFilters } from "@/lib/filters";
import { branchesQuery, meQuery, useMe } from "@/lib/queries";
import { AskPickupDialog } from "./pickup-dialogs";
import { PickupRows } from "./pickup-rows";
import { ValueChecks } from "./value-checks";

const VIEWS = Object.keys(PICKUP_VIEWS) as PickupView[];

/** من طلب مندوباً من التجار، ومن يذهب إليه. الأقرب موعداً أولاً */
export function PickupListPage() {
  const me = useMe();
  const [filters, setFilters] = useFilters("view", "branchId");
  const { branchId } = filters;
  const view = VIEWS.find((code) => code === filters.view) ?? "open";
  const cover = useQuery(meQuery).data?.cover?.id;
  const own = me.scope === "branch";
  const directory = !own && can(me, "branches.read");
  const scope = JSON.stringify([
    me.id,
    cover,
    me.role,
    me.scope,
    me.branchId,
    me.regionId,
    me.permissions,
  ]);
  const branches = useQuery({
    ...branchesQuery,
    queryKey: ["branches", "pickups", scope],
    enabled: directory,
    retry: false,
  });
  const choices =
    directory && branches.isSuccess
      ? branches.data.filter(
          (b) => me.scope === "company" || (me.regionId !== null && b.regionId === me.regionId),
        )
      : [];
  const works = can(me, "shipments.store") || can(me, "couriers.supervise");
  const valid =
    (!own || me.branchId !== null) &&
    (me.scope !== "region" || me.regionId !== null) &&
    (!branchId ||
      (own ? String(me.branchId) === branchId : choices.some((b) => String(b.id) === branchId)));
  const canAsk = valid && own && works && can(me, "merchants.read");
  const key = JSON.stringify([scope, branchId, view]);
  const [asking, setAsking] = useState<string>();
  if (asking && (!canAsk || asking !== key)) setAsking(undefined);
  const change = (partial: Partial<typeof filters>) => {
    setAsking(undefined);
    setFilters(partial);
  };
  if (!works && !can(me, "branches.read"))
    return (
      <Page title="طلبات الاستلام">
        <Notice tone="warn">ليست لديك صلاحية قراءة هذه الطلبات.</Notice>
      </Page>
    );
  const at = own ? String(me.branchId) : branchId;
  return (
    <Page
      title="طلبات الاستلام"
      {...(valid && { download: { name: "pickups" as const, filters: { view, branchId } } })}
      actions={
        canAsk && (
          <Button onClick={() => setAsking(key)}>
            <Plus aria-hidden className="size-4" />
            طلب استلام
          </Button>
        )
      }
    >
      {valid && view !== "closed" && can(me, "pickups.approve") && (
        <ValueChecks branchId={at} scope={scope} />
      )}
      <div className="flex flex-wrap items-center gap-2">
        {VIEWS.map((code) => (
          <Toggle
            key={code}
            pressed={code === view}
            onChange={() => {
              if (code !== view) change({ view: code });
            }}
          >
            {PICKUP_VIEWS[code]}
          </Toggle>
        ))}
        {directory && choices.length > 0 && (
          <FilterSelect
            label="الفرع"
            value={branchId}
            onChange={(event) => change({ branchId: event.target.value })}
          >
            <option value="">كل الفروع</option>
            {!valid && branchId && (
              <option disabled value={branchId}>
                خارج القائمة
              </option>
            )}
            <NamedOptions items={choices} />
          </FilterSelect>
        )}
      </div>
      {directory && !branches.isSuccess && (
        <Panel>
          <ListState query={branches} empty={false} emptyText="" />
        </Panel>
      )}
      {valid ? (
        <PickupRows key={key} scope={scope} branchId={at} view={view} />
      ) : (
        (!directory || !branches.isPending) && (
          <Notice tone="warn">
            <div className="flex flex-wrap items-center justify-between gap-2">
              الفرع المحدد غير متاح في نطاق عملك.
              {branchId && (
                <Button variant="secondary" onClick={() => change({ branchId: "" })}>
                  إزالة تصفية الفرع
                </Button>
              )}
            </div>
          </Notice>
        )
      )}
      {canAsk && asking === key && <AskPickupDialog onClose={() => setAsking(undefined)} />}
    </Page>
  );
}
