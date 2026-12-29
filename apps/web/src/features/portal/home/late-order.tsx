"use client";

import { GOVERNORATES, type LateShipment } from "@dahab/shared";
import { queryOptions } from "@tanstack/react-query";
import { Hourglass } from "lucide-react";
import { Button, Callout, FormError } from "@/components/ui";
import { formatMoment, formatMoney } from "@/lib/format";
import { useSave } from "@/lib/queries";
import { LIVE } from "@/lib/work-queries";
import { own, send } from "../api";

export const lateOrdersQuery = queryOptions({
  queryKey: ["orders", "late"],
  queryFn: () => own<LateShipment[]>("/late-shipments"),
  ...LIVE,
});

/** كتبه موظف في هاتفه بلا إنترنت، ووصل بعد أن خرج من عمله. لا يُضاف حتى يقبله صاحب الحساب */
export function LateOrder({ order, isFirst }: { order: LateShipment; isFirst: boolean }) {
  const save = useSave((step: "create" | "delete") => send(`/late-shipments/${order.id}/${step}`));
  return (
    <Callout
      icon={Hourglass}
      title={`طلب ${order.recipientName} ينتظر قبولك`}
      detail={
        <>
          <p>
            كتبه {order.memberName} بلا إنترنت {formatMoment(order.writtenAt)}، ووصل بعد خروجه من
            العمل.
          </p>
          <p>
            {[
              order.codAmount === 0 ? "مدفوع" : `يدفع الزبون ${formatMoney(order.codAmount)}`,
              `${GOVERNORATES[order.governorate]}، ${order.areaName}، ${order.address}`,
              order.storeName,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
          <FormError error={save.error} />
        </>
      }
      actions={
        <>
          <Button
            variant={isFirst ? "gold" : "primary"}
            busy={save.isPending}
            onClick={() => save.mutate("create")}
          >
            أضفه
          </Button>
          <Button
            variant="secondary"
            disabled={save.isPending}
            onClick={() => save.mutate("delete")}
          >
            احذفه
          </Button>
        </>
      }
    />
  );
}
