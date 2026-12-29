import { amountProblem, needsValue, type OwnShipment, valueProblem } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import type { ParcelValues, RecipientValues } from "@/features/shipments/shipment-input";
import { parcelOf, recipientOf } from "@/features/shipments/shipment-input";
import { useCan } from "../queries";
import { feeQuery } from "./queries";

export interface OrderValues {
  recipient: RecipientValues;
  parcel: ParcelValues;
  reference?: string | null;
}
export const valuesOfOrder = (order: OwnShipment): OrderValues => ({
  recipient: { ...order, phone: order.recipientPhone, phone2: order.recipientPhone2 },
  parcel: order,
  reference: order.reference,
});

/** ما يُكتب في النموذج غير المبلغ. المبلغ محسوب، فلا يُقرأ من حقله */
export const bodyOf = (fields: Record<string, string>, codAmount: number) => ({
  ...recipientOf(fields),
  ...parcelOf(fields),
  codAmount,
  allowOpen: fields.allowOpen === "on",
  reference: fields.reference || null,
});

/**
 * المبلغ كما يفهمه التاجر: يكتب ثمن بضاعته أو المبلغ كاملاً، ونحسب ما يدفعه الزبون وما يبقى له.
 * الأجرة من السيرفر نفسه، ولمن له أن يراها.
 */
export function useAmounts(
  start: ParcelValues,
  { storeId, areaId }: { storeId: number | null; areaId: number | null },
) {
  const seesFee = useCan("fee.read");
  const [price, setPrice] = useState(start.codAmount ? String(start.codAmount) : "");
  const [isPrepaid, setPrepaid] = useState(start.codAmount === 0);
  const [addsFee, setAddsFee] = useState(false);
  const [value, setValue] = useState(start.declaredValue ? String(start.declaredValue) : "");
  const quote = useQuery({
    ...feeQuery(storeId, areaId ?? 0),
    enabled: seesFee && areaId !== null,
  });
  const fee = areaId === null ? undefined : quote.data?.fee;
  const written = Number(price || 0);
  const codAmount = isPrepaid ? 0 : written + (addsFee && written > 0 ? (fee ?? 0) : 0);
  const isWritten = isPrepaid || written > 0;
  const asksValue = isWritten && needsValue(codAmount);
  return {
    ...{ seesFee, price, setPrice, isPrepaid, setPrepaid, addsFee, setAddsFee, value, setValue },
    fee,
    feeError: quote.error,
    codAmount,
    isWritten,
    asksValue,
    /** تُقال تحت الحقل قبل الحفظ، والسيرفر يعيد السؤال نفسه */
    amountNote: isWritten ? amountProblem(codAmount) : null,
    valueNote: value ? valueProblem(codAmount, Number(value)) : null,
    /** بلا أجرة معروفة لا نعرف ما يدفعه الزبون */
    isWaitingForFee: addsFee && !isPrepaid && fee === undefined,
  };
}
export type Amounts = ReturnType<typeof useAmounts>;
