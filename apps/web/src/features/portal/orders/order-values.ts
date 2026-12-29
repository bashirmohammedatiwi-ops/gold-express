import {
  amountProblem,
  type GoodsAsked,
  needsGoodsValue,
  needsValue,
  type OwnShipment,
  type ParcelSize,
  valueProblem,
} from "@dahab/shared";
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
  goods?: OwnShipment["goods"];
  fragile?: boolean;
  parcelSize?: ParcelSize | null;
}
export const valuesOfOrder = (order: OwnShipment): OrderValues => ({
  recipient: { ...order, phone: order.recipientPhone, phone2: order.recipientPhone2 },
  parcel: order,
  fragile: order.fragile,
  parcelSize: order.parcelSize,
  reference: order.reference,
  goods: order.goods,
});

/** ما يُكتب في النموذج غير المبلغ. المبلغ محسوب، فلا يُقرأ من حقله */
export const bodyOf = (
  fields: Record<string, string>,
  { codAmount, goods }: { codAmount: number; goods: readonly GoodsLine[] },
) => ({
  ...recipientOf(fields),
  ...parcelOf(fields),
  codAmount,
  // لا حقل له إذا اختار من بضاعته، والسيرفر يكتبه منها
  description: fields.description || null,
  goods: goods.map(({ goodId, count }) => ({ goodId, count })),
  allowOpen: fields.allowOpen === "on",
  reference: fields.reference || null,
});

export type GoodsLine = OwnShipment["goods"][number];

/**
 * المبلغ كما يفهمه التاجر: يكتب ثمن بضاعته أو المبلغ كاملاً، ونحسب ما يدفعه الزبون وما يبقى له.
 * الأجرة من السيرفر نفسه، ولمن له أن يراها.
 */
export function useAmounts(
  start: ParcelValues,
  {
    storeId,
    areaId,
    asked,
  }: {
    storeId: number | null;
    areaId: number | null;
    /** لطلب جديد وحده */
    asked: GoodsAsked | undefined;
  },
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
  const asksValue =
    isWritten &&
    (needsValue(codAmount) || (asked !== undefined && needsGoodsValue(asked, { codAmount })));
  return {
    ...{ seesFee, price, setPrice, isPrepaid, setPrepaid, addsFee, setAddsFee, value, setValue },
    /**
     * مجموع البضاعة يملأ ثمنها، ما لم يكتب التاجر غيره. ومن لا يرى الأجرة يكتب المبلغ كله،
     * والمجموع بلا توصيل، فلا نكتبه له.
     */
    fill: ({ before, after }: { before: number; after: number }) => {
      if (!seesFee || isPrepaid) return;
      const isEmpty = price === "";
      /** حُفظ من قبل مجموعاً ومعه أجرته */
      const isWithFee = !addsFee && before > 0 && written === before + (fee ?? 0);
      if (!isEmpty && !isWithFee && written !== before) return;
      setPrice(after === 0 ? "" : String(after));
      if (isEmpty || isWithFee) setAddsFee(true);
    },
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
