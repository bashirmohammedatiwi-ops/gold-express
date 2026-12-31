"use client";

import {
  can,
  counted,
  PICKUP_MISSES,
  PICKUP_VIEWS,
  type Pickup,
  type PickupView,
  pickupTimeText,
  placeKey,
} from "@dahab/shared";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useState } from "react";
import { NamedOptions } from "@/components/choices";
import { Page } from "@/components/page";
import {
  Button,
  FilterSelect,
  ListState,
  LoadMore,
  Notice,
  OpenLink,
  Panel,
  SearchInput,
  Table,
  Toggle,
} from "@/components/ui";
import { RequestError } from "@/lib/api";
import { useFilters } from "@/lib/filters";
import { formatNumber, isoDate } from "@/lib/format";
import { branchesQuery, meQuery, useMe } from "@/lib/queries";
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

const plain = (text: string) => placeKey(text.toLowerCase().replace(/[ـً-ٰٟ]/g, ""));

function PickupRows({
  scope,
  branchId,
  view,
}: {
  scope: string;
  branchId: string;
  view: PickupView;
}) {
  const base = pickupsQuery({ view, branchId });
  const query = useInfiniteQuery({
    ...base,
    queryKey: [...base.queryKey, scope],
    refetchOnMount: "always",
    retry: false,
  });
  const [asked, setAsked] = useState<{ is: Asked; pickup: Pickup }>();
  const [text, setText] = useState("");
  const [unassigned, setUnassigned] = useState(false);
  const denied =
    query.error instanceof RequestError &&
    ([401, 403, 404].includes(query.error.status) || query.error.code === "work_changed");
  const pageFailed = query.isFetchNextPageError && !denied;
  const usable =
    query.isFetchedAfterMount &&
    !query.isPlaceholderData &&
    !query.isPaused &&
    (query.isSuccess || pageFailed);
  const pickups = usable
    ? (query.data?.pages
        .flatMap((page) => page.items)
        .filter((p) => !branchId || String(p.branchId) === branchId) ?? [])
    : [];
  const term = plain(text);
  const shown = pickups.filter(
    (p) =>
      (!unassigned || !p.courierId) &&
      (!term ||
        plain(
          [p.merchantName, p.storeName, p.merchantPhone, p.courierName, p.branchName].join(" "),
        ).includes(term)),
  );
  const Asked = asked && DIALOGS[asked.is];
  if (asked && !shown.includes(asked.pickup)) setAsked(undefined);
  const filter = !!text || unassigned;
  return (
    <Panel>
      {usable && (pickups.length > 0 || filter) && (
        <div className="grid min-w-0 gap-2 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <SearchInput
              label="بحث في الطلبات المحمّلة بالاسم أو الهاتف"
              value={text}
              onChange={setText}
            />
            {view !== "closed" && (
              <Toggle pressed={unassigned} onChange={setUnassigned}>
                بلا مندوب {formatNumber(pickups.filter((p) => !p.courierId).length)}
              </Toggle>
            )}
            {filter && (
              <Button
                variant="quiet"
                onClick={() => {
                  setText("");
                  setUnassigned(false);
                }}
              >
                مسح التصفية
              </Button>
            )}
          </div>
          {filter && (
            <p role="status" className="text-sm text-muted">
              {shown.length
                ? `المعروض ${formatNumber(shown.length)} من ${counted(pickups.length, "request", "object")}`
                : "لا طلب مطابق ضمن الطلبات المحمّلة."}
            </p>
          )}
        </div>
      )}
      {query.isPaused && (
        <p role="status" className="p-4">
          بانتظار الاتصال لتحديث طلبات الاستلام.
        </p>
      )}
      {shown.length > 0 && (
        <PickupTable
          pickups={shown}
          busy={query.isFetching}
          onAsk={(is, pickup) => setAsked({ is, pickup })}
        />
      )}
      {pageFailed ? (
        <p role="alert" className="p-3">
          تعذّر تحميل بقية الطلبات. أعد المحاولة من «عرض المزيد».
        </p>
      ) : (
        !query.isPaused && (
          <ListState
            query={{
              error: query.error,
              isPending: !usable && !query.isError,
              refetch: query.refetch,
            }}
            empty={pickups.length === 0}
            emptyText={EMPTY[view]}
          />
        )
      )}
      {usable && (!query.isFetching || query.isFetchingNextPage) && <LoadMore query={query} />}
      {asked && Asked && shown.includes(asked.pickup) && (
        <Asked pickup={asked.pickup} onClose={() => setAsked(undefined)} />
      )}
    </Panel>
  );
}

function PickupTable({
  pickups,
  busy,
  onAsk,
}: {
  pickups: Pickup[];
  busy: boolean;
  onAsk: (is: Asked, pickup: Pickup) => void;
}) {
  const me = useMe();
  const today = isoDate();
  return (
    <Table head={["التاجر", "الموعد", "الشحنات", "المندوب", "الحالة", ""]}>
      {pickups.map((pickup) => {
        const works =
          worksAt(me, pickup.branchId, "shipments.store") ||
          worksAt(me, pickup.branchId, "couriers.supervise");
        return (
          <tr key={pickup.id}>
            <td>
              {me.scope !== "branch" && (
                <span className="block wrap-anywhere text-xs text-muted">{pickup.branchName}</span>
              )}
              <span className="font-semibold wrap-anywhere">
                {[pickup.merchantName, pickup.storeName].filter(Boolean).join("، ")}
              </span>
              <span className="block wrap-anywhere text-xs text-muted">
                <a className="text-link underline" href={`tel:${pickup.merchantPhone}`}>
                  <bdi dir="ltr">{pickup.merchantPhone}</bdi>
                </a>
                {pickup.address && `، ${pickup.address}`}
              </span>
              {pickup.note && (
                <span className="block wrap-anywhere text-xs text-muted">{pickup.note}</span>
              )}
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
            <td className="md:text-end">
              {pickup.endedAt === null &&
              works &&
              !["done", "cancelled"].includes(pickup.status) ? (
                <span className="inline-flex flex-wrap gap-1 max-md:mt-1 md:justify-end">
                  <Button
                    disabled={busy}
                    variant="secondary"
                    onClick={() => onAsk("assign", pickup)}
                  >
                    {pickup.courierId ? "غيّر المندوب" : "أسند مندوباً"}
                  </Button>
                  <Button disabled={busy} variant="quiet" onClick={() => onAsk("move", pickup)}>
                    الموعد
                  </Button>
                  <Button disabled={busy} variant="quiet" onClick={() => onAsk("cancel", pickup)}>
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
