"use client";

import {
  counted,
  PICKUP_MISSES,
  type Pickup,
  type PickupView,
  pickupTimeText,
  placeKey,
} from "@dahab/shared";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useState } from "react";
import {
  Button,
  ListState,
  LoadMore,
  OpenLink,
  Panel,
  SearchInput,
  Table,
  Toggle,
} from "@/components/ui";
import { RequestError } from "@/lib/api";
import { formatNumber, isoDate } from "@/lib/format";
import { useMe } from "@/lib/queries";
import { worksAt } from "@/lib/work";
import { pickupsQuery } from "@/lib/work-queries";
import { PickupBadge } from "./handover-status";
import { AssignDialog, CancelDialog, MoveDialog } from "./pickup-dialogs";

const EMPTY: Record<PickupView, string> = {
  open: "لا تاجر ينتظر مندوباً الآن.",
  late: "لا طلب متأخر.",
  closed: "لم ينته طلب بعد.",
};
const DIALOGS = { assign: AssignDialog, move: MoveDialog, cancel: CancelDialog };
type Asked = keyof typeof DIALOGS;

const plain = (text: string) => placeKey(text.toLowerCase().replace(/[ـً-ٰٟ]/g, ""));

/** طلبات فرع واحد أو كلها، وما يُفعل بكل منها. البحث داخل ما حُمّل */
export function PickupRows({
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
