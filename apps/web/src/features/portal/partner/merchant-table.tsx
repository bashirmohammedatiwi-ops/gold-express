import { type OwnMerchant, PARTNER_LINK_LABELS } from "@dahab/shared";
import Link from "next/link";
import { Badge, Table, textLink } from "@/components/ui";
import { queryString } from "@/lib/api";
import { formatDate, formatMoney, formatNumber } from "@/lib/format";
import { useCan } from "../queries";

/** تجار الشريك: لكل واحد كم طلباً في الطريق وكم له */
export function MerchantTable({
  merchants,
  isActive,
  q = "",
}: {
  merchants: OwnMerchant[];
  /** من لا يعمل معه الآن لا يعرف الشريك طلباته ولا ماله */
  isActive: boolean;
  /** وجده برقم طلب، فيفتحه على هذا الطلب */
  q?: string;
}) {
  const seesOrders = useCan("shipments.read");
  const seesMoney = useCan("money.use");
  const head = [
    "التاجر",
    ...(isActive && seesOrders ? ["طلبات لم تصل بعد"] : []),
    ...(isActive && seesMoney ? ["لم يُدفع له بعد"] : []),
    ...(isActive ? [] : ["الحالة"]),
  ];
  return (
    <Table head={head}>
      {merchants.map(({ id, merchantId, name, reference, status, askedAt, ...one }) => (
        <tr key={id}>
          <td className="max-md:basis-full">
            {merchantId === null ? (
              <b className="font-semibold">{name}</b>
            ) : (
              <Link href={`/partner/${merchantId}${queryString({ q })}`} className={textLink}>
                {name}
              </Link>
            )}
            {status !== "active" && isActive && (
              <>
                {" "}
                <Badge>{PARTNER_LINK_LABELS[status]}</Badge>
              </>
            )}
            <span className="block text-xs text-muted">
              رقمه عندك <bdi>{reference}</bdi>
              {one.isPaidToPartner && " · يخرج ماله في كشوفك"}
            </span>
          </td>
          {isActive && seesOrders && (
            <td className="tabular-nums">
              {one.running === null ? "" : formatNumber(one.running)}
            </td>
          )}
          {isActive && seesMoney && (
            <td className="font-semibold whitespace-nowrap tabular-nums">
              {one.due !== null && merchantId !== null && (
                <Link href={`/partner/${merchantId}/money`} className={textLink}>
                  <bdi>{formatMoney(one.due)}</bdi>
                </Link>
              )}
            </td>
          )}
          {!isActive && (
            <td>
              {PARTNER_LINK_LABELS[status]}، سُئل {formatDate(askedAt)}
            </td>
          )}
        </tr>
      ))}
    </Table>
  );
}
