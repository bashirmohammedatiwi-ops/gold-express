"use client";

import type { TripShipment } from "@dahab/shared";
import Link from "next/link";
import { useState } from "react";
import { Badge, Pages, Panel, PanelTitle, Table, textLink } from "@/components/ui";
import { amountText, formatMoment } from "@/lib/format";

const PAGE_SIZE = 50;

/** الناقصة أولاً، ثم ما لم يصل من رحلة تُستلم الآن، لأنها ما يُبحث عنه */
export function ManifestPanel({
  shipments,
  isArriving,
}: {
  shipments: TripShipment[];
  isArriving: boolean;
}) {
  const [page, setPage] = useState(1);
  const isAwaited = ({ arrivedAt }: TripShipment) => isArriving && arrivedAt === null;
  const urgencyOf = (one: TripShipment) => (one.isMissing ? 2 : isAwaited(one) ? 1 : 0);
  // رحلة بلا أكياس، أو لم يُستلم منها شيء: لا عمود فارغ
  const hasBags = shipments.some(({ bagCode }) => bagCode);
  const hasArrivals = isArriving || shipments.some((one) => one.isMissing || one.arrivedAt);
  const sorted = shipments.toSorted((a, b) => urgencyOf(b) - urgencyOf(a));
  return (
    <Panel>
      <PanelTitle>قائمة الشحنات</PanelTitle>
      {shipments.length === 0 && (
        <p className="px-5 py-10 text-center text-muted">لم تُحمَّل فيها شحنة بعد.</p>
      )}
      {shipments.length > 0 && (
        <>
          <Table
            head={[
              "الشحنة",
              ...(hasBags ? ["الكيس"] : []),
              "المنطقة",
              "المبلغ (د.ع)",
              ...(hasArrivals ? ["الوصول"] : []),
            ]}
          >
            {sorted.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((shipment) => (
              <tr key={shipment.number}>
                <td>
                  <Link href={`/shipments/${shipment.number}`} className={textLink}>
                    <bdi dir="ltr">{shipment.number}</bdi>
                  </Link>
                </td>
                {hasBags && <td>{shipment.bagCode && <bdi dir="ltr">{shipment.bagCode}</bdi>}</td>}
                <td>{shipment.areaName}</td>
                <td className="tabular-nums">{amountText(shipment.codAmount)}</td>
                {hasArrivals && (
                  <td>
                    {shipment.isMissing ? (
                      <Badge tone="bad">ناقصة</Badge>
                    ) : isAwaited(shipment) ? (
                      <Badge tone="warn">لم تصل بعد</Badge>
                    ) : (
                      shipment.arrivedAt && formatMoment(shipment.arrivedAt)
                    )}
                  </td>
                )}
              </tr>
            ))}
          </Table>
          <Pages page={page} size={PAGE_SIZE} total={shipments.length} onChange={setPage} />
        </>
      )}
    </Panel>
  );
}
