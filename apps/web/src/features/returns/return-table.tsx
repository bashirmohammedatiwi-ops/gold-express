import {
  can,
  RETURN_SIZE_LABELS,
  type ReturnRow,
  returnPlaceText,
  returnReason,
} from "@dahab/shared";
import Link from "next/link";
import { Badge, Table, textLink } from "@/components/ui";
import { formatMoment } from "@/lib/format";
import { useMe } from "@/lib/queries";

const HEAD = ["الشحنة", "النوع", "التاجر", "فرع التاجر", "سبب الرجوع", "أين هي", "منذ"];

export function ReturnTable({ rows }: { rows: ReturnRow[] }) {
  const read = can(useMe(), "shipments.read");
  return (
    <Table head={HEAD}>
      {rows.map((row) => (
        <tr key={row.number}>
          <td>
            {read ? (
              <Link prefetch={false} href={`/shipments/${row.number}`} className={textLink}>
                <bdi dir="ltr">{row.number}</bdi>
              </Link>
            ) : (
              <bdi dir="ltr">{row.number}</bdi>
            )}
            {row.recipientName && (
              <span className="block text-xs text-muted">{row.recipientName}</span>
            )}
          </td>
          <td data-beside>
            <Badge tone={row.size === "part" ? "warn" : "return"}>
              {RETURN_SIZE_LABELS[row.size]}
            </Badge>
          </td>
          <td>
            {row.merchantName}
            {row.storeName && row.storeName !== row.merchantName && (
              <span className="block text-xs text-muted">{row.storeName}</span>
            )}
          </td>
          <td>{row.originBranchName}</td>
          <td>{returnReason(row)}</td>
          <td>
            {!read || row.tripId === null ? (
              returnPlaceText(row)
            ) : (
              <Link prefetch={false} href={`/trips/${row.tripId}`} className={textLink}>
                {returnPlaceText(row)}
              </Link>
            )}
          </td>
          <td className="whitespace-nowrap">{formatMoment(row.since)}</td>
        </tr>
      ))}
    </Table>
  );
}
