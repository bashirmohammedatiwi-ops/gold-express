"use client";

import { counted, type FilterValues, type ShipmentTotals } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui";
import { formatMoney, formatNumber } from "@/lib/format";
import { shipmentTotalsQuery } from "@/lib/queries";

export const countText = ({ count, isMore }: ShipmentTotals): string => {
  if (count === 0) return "لا شحنة";
  return isMore ? `أكثر من ${counted(count, "shipment", "object")}` : counted(count, "shipment");
};

/** كم شحنة في القائمة كلها ومجموع مبالغها، لا ما حُمّل منها */
export function ListTotals({
  filters,
  scope,
  visible,
  loaded,
}: {
  filters: FilterValues;
  scope: string;
  visible: boolean;
  loaded: number;
}) {
  const base = shipmentTotalsQuery(filters);
  const totals = useQuery({
    ...base,
    queryKey: [...base.queryKey, scope],
    refetchOnMount: "always",
    retry: false,
    staleTime: 0,
  });
  if (!visible) return null;
  if (totals.isError)
    return (
      <div className="flex flex-wrap items-center gap-2 text-sm" role="alert">
        تعذّر تحديث الإجمالي.
        <Button variant="quiet" onClick={() => void totals.refetch()}>
          أعد حساب الإجمالي
        </Button>
      </div>
    );
  if (!totals.data || !totals.isFetchedAfterMount || totals.isPaused || totals.isFetching)
    return <p className="min-h-6 text-muted">نعدّها…</p>;
  const data = totals.data;
  const { count, amount, hidden, isMore } = data;
  return (
    <p role="status" className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
      <b className="figure text-lg">{countText(data)}</b>
      {loaded > 0 && loaded < count && (
        <span className="text-sm text-muted">المحمّل {formatNumber(loaded)}</span>
      )}
      {isMore ? (
        <span className="text-sm text-muted">ضيّق البحث لحساب المبالغ بدقة.</span>
      ) : (
        <>
          {amount !== null && count > hidden && (
            <span className="text-muted">مبالغها {formatMoney(amount)}</span>
          )}
          {hidden > 0 && (
            <span className="text-muted">
              لا يشمل المجموع {counted(hidden, "shipment")} لم يُعدّ نقدها بعد
            </span>
          )}
        </>
      )}
    </p>
  );
}
