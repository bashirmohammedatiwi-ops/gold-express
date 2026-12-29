"use client";

import { counted, type OwnPickupPlace } from "@dahab/shared";
import { useInfiniteQuery } from "@tanstack/react-query";
import Link from "next/link";
import { StepsLine } from "@/components/steps-line";
import {
  Button,
  Dot,
  FormError,
  ListState,
  LoadMore,
  More,
  Notice,
  Panel,
  PanelTitle,
  Row,
  Rows,
  textLink,
} from "@/components/ui";
import { formatNumber } from "@/lib/format";
import { useHoldBack } from "../orders/hold-back";
import { ordersAt } from "../orders/places-bar";
import { PrintWaiting } from "../orders/print-waiting";
import { ordersQuery } from "../orders/queries";
import { AskCourier, AskedPickup } from "./pickup-time";

/**
 * ما يخرج من مكان واحد مع المندوب، بخطواته الثلاث: ملصق، ثم موعد، ثم عدّ يؤكده.
 * المفتوح منها الخطوة التي عليه الآن وحدها، فلا يبحث أين يضغط.
 */
export function PickupPlace({
  place,
  isFirst,
  isCounted,
}: {
  place: OwnPickupPlace;
  isFirst: boolean;
  /** عدّها المندوب وينتظر تأكيده فوق هذه البطاقة، فلا خطوة هنا قبله */
  isCounted: boolean;
}) {
  const { ready, unprinted, pickup, storeName, storeId, times } = place;
  const needsLabels = unprinted > 0;
  if (ready === 0 && !pickup) {
    return (
      <Panel className="p-5">
        <HeldBack count={place.heldBack} name={storeName} />
      </Panel>
    );
  }
  return (
    <Panel waiting={isFirst && ready > 0 && !pickup}>
      <PanelTitle>
        {storeName && `${storeName}: `}
        {counted(ready, "request")} للمندوب
      </PanelTitle>
      <div className="grid gap-5 px-5 pb-5">
        <StepsLine
          label="ما بقي حتى يأخذها المندوب"
          steps={[
            { label: "ملصق على كل طرد", state: needsLabels && !isCounted ? "now" : "done" },
            {
              label: "اطلب المندوب",
              state: pickup || isCounted ? "done" : needsLabels ? "next" : "now",
            },
            {
              label: "عدّها معه وأكّد",
              state: isCounted || (pickup && !needsLabels) ? "now" : "next",
            },
          ]}
        />
        {isCounted && (
          <Notice tone="warn">المندوب عندك الآن. أكّد ما عدّه أولاً، ثم ترى هنا ما بقي.</Notice>
        )}
        {needsLabels && !isCounted && (
          <div className="grid gap-2">
            <p>
              {unprinted === ready
                ? "لم تُطبع ملصقاتها بعد."
                : `بقي ${counted(unprinted, "request")} بلا ملصق.`}{" "}
              بلا ملصق لا يعرف المندوب لمن الطرد.
            </p>
            <div className="grid sm:justify-start">
              <PrintWaiting
                count={unprinted}
                storeId={storeId}
                variant={isFirst ? "gold" : "primary"}
                size="main"
              />
            </div>
          </div>
        )}
        {isCounted ? null : pickup ? (
          <AskedPickup pickup={pickup} times={times} />
        ) : needsLabels ? (
          <More label="اطلب المندوب الآن، وأطبعها قبل أن يصل">
            <AskCourier place={place} isFirst={false} />
          </More>
        ) : (
          <AskCourier place={place} isFirst={isFirst} />
        )}
        <Leaving place={place} />
      </div>
    </Panel>
  );
}

/** ما سيأخذه بأسمائه، ومنه ما يُبقيه عنده */
function Leaving({ place: { storeId, ready, heldBack } }: { place: OwnPickupPlace }) {
  return (
    <div className="border-t border-line pt-2">
      <More label={`ما سيأخذه المندوب (${formatNumber(ready)})`}>
        <LeavingList storeId={storeId} />
      </More>
      {heldBack > 0 && <HeldBack count={heldBack} />}
    </div>
  );
}

const HeldBack = ({ count, name }: { count: number; name?: string | null }) => (
  <p>
    {name && `${name}: `}أبقيت عندك {counted(count, "request", "object")}، فلا يأخذها المندوب.{" "}
    <Link href={ordersAt("yours", "held_back")} className={textLink}>
      افتحها
    </Link>
  </p>
);

function LeavingList({ storeId }: { storeId: number | null }) {
  const query = useInfiniteQuery(
    ordersQuery({ place: "yours", mark: "going", storeId: storeId ? String(storeId) : "" }),
  );
  const hold = useHoldBack();
  const orders = query.data?.pages.flatMap((page) => page.items) ?? [];
  return (
    <div className="-mx-5">
      <ListState query={query} empty={orders.length === 0} emptyText="لا شيء يأخذه الآن." />
      <Rows>
        {orders.map(({ number, recipientName, areaName, isPrinted }) => (
          <Row
            key={number}
            mark={<Dot tone={isPrinted ? "good" : "warn"} />}
            title={
              <Link href={`/orders/${number}`} className={textLink}>
                {recipientName ?? number}
              </Link>
            }
            detail={[areaName, isPrinted ? "ملصقه مطبوع" : "بلا ملصق"].filter(Boolean).join("، ")}
            aside={
              <Button
                variant="quiet"
                disabled={hold.isPending}
                aria-label={`أبقِ طلب ${recipientName ?? number} عندي`}
                onClick={() => hold.mutate({ numbers: [number], isHeldBack: true })}
              >
                أبقه عندي
              </Button>
            }
          />
        ))}
      </Rows>
      <FormError error={hold.error} />
      <LoadMore query={query} />
    </div>
  );
}
