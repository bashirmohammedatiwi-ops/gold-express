"use client";

import { counted, type FilterValues, type ShipmentTotals } from "@dahab/shared";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { formatMoney } from "@/lib/format";
import { shipmentTotalsQuery } from "@/lib/queries";

export const countText = ({ count, isMore }: ShipmentTotals): string => {
  if (count === 0) return "لا شحنة";
  return isMore ? `أكثر من ${counted(count, "shipment", "object")}` : counted(count, "shipment");
};

/** كم شحنة في القائمة كلها ومجموع مبالغها، لا ما حُمّل منها */
export function ListTotals({ filters }: { filters: FilterValues }) {
  const { data } = useQuery({ ...shipmentTotalsQuery(filters), placeholderData: keepPreviousData });
  if (!data) return <p className="min-h-6 text-muted">نعدّها…</p>;
  const { count, amount, hidden } = data;
  return (
    <p role="status" className="min-h-6">
      <b className="figure text-lg">{countText(data)}</b>
      {amount !== null && count > hidden && (
        <span className="text-muted"> مبالغها {formatMoney(amount)}</span>
      )}
      {hidden > 0 && (
        <span className="text-muted">
          ، وليس فيها {counted(hidden, "shipment")} نقدها لم يُعدّ بعد
        </span>
      )}
    </p>
  );
}
