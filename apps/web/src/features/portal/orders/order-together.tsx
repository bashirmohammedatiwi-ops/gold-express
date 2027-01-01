"use client";

import { inOrderWords, type OwnShipment, orderNumbers } from "@dahab/shared";
import { OrderParcels } from "@/features/shipments/order-parcels";
import { formatMoney } from "@/lib/format";
import { PrintLabels } from "./print-labels";
import { arrivedWord } from "./where";

type Siblings = Pick<OwnShipment, "number" | "parcel" | "siblings">;

/** مال الطلب كله. الأجرة على طرد واحد منه، فلا تُقرأ من أوله وحده. وما أُلغي لا مبلغ له */
export function wholeOrder({ codAmount, fee, siblings }: OwnShipment) {
  const parcels = [{ codAmount, fee }, ...siblings.filter(({ status }) => status !== "cancelled")];
  const sum = (amounts: number[]) => amounts.reduce((total, amount) => total + amount, 0);
  const paid = sum(parcels.map((one) => one.codAmount));
  if (fee === null) return { paid, fee, net: null };
  const fees = sum(parcels.map((one) => one.fee ?? 0));
  return { paid, fee: fees, net: paid - fees };
}

/** ما بقي منه عنده، فيُطبع معاً */
export const toPrint = ({ siblings, ...order }: Siblings) =>
  orderNumbers({ ...order, siblings: siblings.filter(({ status }) => status === "new") });

/** بقية طرود الطلب: أين كل منها، وكم على الزبون عنها كلها */
export function OrderTogether({ order }: { order: OwnShipment }) {
  const { paid, fee } = wholeOrder(order);
  return (
    <OrderParcels
      shipment={{
        parcel: order.parcel,
        siblings: order.siblings.map((one) => ({
          ...one,
          title: inOrderWords(arrivedWord(one.title)),
        })),
      }}
      href={(number) => `/orders/${number}`}
      total={`عنها كلها: ${formatMoney(paid)} من الزبون${fee === null ? "" : `، وأجرة التوصيل ${formatMoney(fee)}`}`}
      print={
        order.mayPrint && <PrintLabels numbers={toPrint(order)}>اطبع ملصقاتها كلها</PrintLabels>
      }
    />
  );
}
