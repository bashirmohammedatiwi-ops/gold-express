"use client";

import { GOVERNORATES, OWN_PLACES, type OwnShipmentSummary, parcelText } from "@dahab/shared";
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
  const head = ["الزبون", "أين هو", "إلى", "المبلغ", ...(base ? [] : ["عليك الآن"])];
  const say = base ? aboutHim : asIs;
  return (
    <Table head={selected ? ["", ...head] : head}>
      {orders.map((order) => (
        <tr key={order.number}>
          {selected && (
            <td className="w-12">
              <label className="-m-2.5 grid size-11 place-items-center">
                <input
                  type="checkbox"
                  aria-label={`حدد طلب ${order.recipientName ?? order.number}`}
                  checked={selected.has(order.number)}
                  onChange={(event) => onSelect?.([order.number], event.target.checked)}
                  className="size-5 accent-brand"
                />
              </label>
            </td>
          )}
          <td className="max-md:flex-1">
            <Link href={`${base ?? "/orders"}/${order.number}`} className={textLink}>
              {order.recipientName ?? order.recipientPhone}
            </Link>
            <span className="block text-xs text-muted">
              <bdi>{order.recipientPhone}</bdi>
              {order.storeName && ` · ${order.storeName}`}
              {order.parcel && ` · ${parcelText(order.parcel)}`}
            </span>
          </td>
          <td className="max-md:basis-full">
            <span className="flex items-start gap-2">
              <span className="pt-2">
                <Dot tone={order.need ? "bad" : PLACE_TONES[order.place]} />
              </span>
              <span>
                <b className="block font-semibold">{say(OWN_PLACES[order.place])}</b>
                <span className="block text-xs text-muted">{say(whereIs(order))}</span>
              </span>
            </span>
          </td>
          <td>
            {GOVERNORATES[order.governorate]}
            {order.areaName && `، ${order.areaName}`}
          </td>
          <td data-beside className="font-semibold whitespace-nowrap tabular-nums">
            {order.codAmount === 0 ? "مدفوع" : formatMoney(order.codAmount)}
          </td>
          {!base && (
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
