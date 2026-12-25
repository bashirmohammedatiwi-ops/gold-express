"use client";

import type { TripShipment } from "@dahab/shared";
import Link from "next/link";
import { useState } from "react";
import { Badge, Pages, Panel, PanelTitle, Table, textLink } from "@/components/ui";
import { formatMoment, formatNumber } from "@/lib/format";

const PAGE_SIZE = 50;

/** الناقصة أولاً، لأنها ما يُبحث عنه */
export function ManifestPanel({ shipments }: { shipments: TripShipment[] }) {
  const [page, setPage] = useState(1);
  const sorted = shipments.toSorted((a, b) => Number(b.isMissing) - Number(a.isMissing));
  return (
    <Panel>
      <PanelTitle>قائمة الشحنات</PanelTitle>
      {shipments.length === 0 && (
        <p className="px-5 py-10 text-center text-muted">لم تُحمَّل فيها شحنة بعد.</p>
      )}
      {shipments.length > 0 && (
        <>
          <Table head={["الشحنة", "الكيس", "المنطقة", "المبلغ (د.ع)", "الوصول"]}>
            {sorted.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((shipment) => (
              <tr key={shipment.number}>
                <td>
                  <Link href={`/shipments/${shipment.number}`} className={textLink}>
                    <bdi dir="ltr">{shipment.number}</bdi>
                  </Link>
                </td>
                <td>{shipment.bagCode && <bdi dir="ltr">{shipment.bagCode}</bdi>}</td>
                <td>{shipment.areaName}</td>
                <td className="tabular-nums">{formatNumber(shipment.codAmount)}</td>
                <td>
                  {shipment.isMissing ? (
                    <Badge tone="bad">ناقصة</Badge>
                  ) : (
                    shipment.arrivedAt && formatMoment(shipment.arrivedAt)
                  )}
                </td>
              </tr>
            ))}
          </Table>
          <Pages page={page} size={PAGE_SIZE} total={shipments.length} onChange={setPage} />
        </>
      )}
    </Panel>
  );
}
