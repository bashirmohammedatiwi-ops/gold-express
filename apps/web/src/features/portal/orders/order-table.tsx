"use client";

import {
  GOVERNORATES,
  isPart,
  type OwnShipmentSummary,
  parcelHandling,
  parcelText,
} from "@dahab/shared";
import Link from "next/link";
import { Dot, Table, textLink } from "@/components/ui";
import { formatMoney } from "@/lib/format";
import { aboutHim, asIs, nextHref, PLACE_TONES, whereIs } from "./where";

/** كل طلب بجملة تقول أين هو، وبجانبها ما على التاجر أن يفعله. بلا شيء عليه تبقى خانته فارغة */
export function OrderTable({
  orders,
  selected,
  onSelect,
  base,
}: {
  orders: readonly OwnShipmentSummary[];
  /** بدونه لا تحديد */
  selected?: ReadonlySet<string> | undefined;
  onSelect?: (numbers: string[], on: boolean) => void;
  /** طلبات تاجر آخر يقرؤها شريكه: هنا تُفتح، ولا شيء عليه فيها */
  base?: string;
}) {
  // قائمة لا ينتظر فيها شيء بلا عمود فارغ
  const hasSteps = !base && orders.some(({ next }) => next);
  // «في مخزننا» و«كربلاء، المركز» تُفهمان وحدهما، فلا اسم فوقهما في بطاقة الهاتف
  const head = [
    "الزبون",
    ...["أين هو", "إلى"].map((name) => <span key={name}>{name}</span>),
    "المبلغ",
    ...(hasSteps ? [<span key="next">عليك الآن</span>] : []),
  ];
  const say = base ? aboutHim : asIs;
  // في صفحة تاجر واحد لا يُعاد اسمه على كل طلب، إلا إذا كان له أكثر من متجر
  const hasStores = !base || new Set(orders.map(({ storeName }) => storeName)).size > 1;
  return (
    <Table head={head}>
      {orders.map((order) => (
        <tr key={order.number}>
          <td className="max-md:flex-1">
            <span className="flex items-center gap-2">
              {selected && (
                <label className="-my-2.5 -ms-2.5 grid size-11 shrink-0 place-items-center">
                  <input
                    type="checkbox"
                    aria-label={`حدد طلب ${order.recipientName ?? order.number}`}
                    checked={selected.has(order.number)}
                    onChange={(event) => onSelect?.([order.number], event.target.checked)}
                    className="size-5 accent-brand"
                  />
                </label>
              )}
              <span className="min-w-0">
                <Link href={`${base ?? "/orders"}/${order.number}`} className={textLink}>
                  {order.recipientName ?? order.recipientPhone}
                </Link>
                <span className="block text-xs text-muted wrap-anywhere">
                  <bdi dir="ltr">#{order.number}</bdi>
                  {order.reference && order.reference !== order.number && (
                    <>
                      {" "}
                      · وصل <bdi>{order.reference}</bdi>
                    </>
                  )}
                </span>
                <span className="block text-xs text-muted">
                  <bdi>{order.recipientPhone}</bdi>
                  {hasStores && order.storeName && ` · ${order.storeName}`}
                  {parcelHandling(order) && (
                    <strong className="text-link"> · {parcelHandling(order)}</strong>
                  )}
                  {order.parcel && ` · ${parcelText(order.parcel)}`}
                </span>
              </span>
            </span>
          </td>
          <td className="max-md:basis-full">
            <span className="flex items-baseline gap-2">
              <Dot tone={order.need ? "bad" : PLACE_TONES[order.place]} />
              {say(whereIs(order))}
            </span>
          </td>
          <td className="max-md:text-sm max-md:text-muted">
            {GOVERNORATES[order.governorate]}
            {order.areaName && `، ${order.areaName}`}
          </td>
          <td data-beside className="font-semibold whitespace-nowrap tabular-nums">
            {isPart(order.number)
              ? "قطع راجعة"
              : order.codAmount > 0
                ? formatMoney(order.codAmount)
                : // باقي التسليم الجزئي يرجع وحده بلا مبلغ، فلا يُقرأ كأن ماله وصل
                  order.place !== "back" && order.place !== "ended" && "مدفوع"}
          </td>
          {hasSteps && (
            <td className="empty:hidden md:empty:table-cell">
              {order.next && (
                <Link href={nextHref(order)} className={textLink}>
                  {order.next.text}
                </Link>
              )}
            </td>
          )}
        </tr>
      ))}
    </Table>
  );
}
