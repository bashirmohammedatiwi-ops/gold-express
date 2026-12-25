import {
  FAILURE_REASONS,
  FINAL_STATUSES,
  LATE_HOURS,
  type ShipmentSummary,
  shipmentHolder,
} from "@dahab/shared";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { Table, textLink } from "@/components/ui";
import { amountText, formatDate, formatMoment, formatNumber } from "@/lib/format";
import { JourneyMini, StatusBadge } from "./journey";

/** قائمة الشحنات، مع تحديد أكثر من واحدة لطباعة ملصقاتها */
export function ShipmentTable({
  shipments,
  selected,
  onSelect,
}: {
  shipments: ShipmentSummary[];
  selected: ReadonlySet<string>;
  onSelect: (numbers: string[], on: boolean) => void;
}) {
  const shown = shipments.map((s) => s.number);
  const allSelected = shown.every((number) => selected.has(number));
  return (
    <Table
      head={[
        <input
          key="all"
          type="checkbox"
          aria-label="تحديد كل المعروض"
          checked={allSelected}
          onChange={(event) => onSelect(shown, event.target.checked)}
          className="size-5 accent-brand"
        />,
        "الشحنة",
        "المسار",
        "أين وصلت",
        "بعهدة",
        "المبلغ (د.ع)",
        "ملاحظة",
      ]}
    >
      {shipments.map((s) => (
        <tr key={s.number}>
          <td>
            <input
              type="checkbox"
              aria-label={`تحديد ${s.number}`}
              checked={selected.has(s.number)}
              onChange={(event) => onSelect([s.number], event.target.checked)}
              className="size-5 accent-brand"
            />
          </td>
          <td className="whitespace-nowrap">
            <Link href={`/shipments/${s.number}`} dir="ltr" className={`${textLink} tabular-nums`}>
              {s.number}
            </Link>
            <span className="block text-xs text-muted">{s.storeName ?? s.merchantName}</span>
          </td>
          <td className="whitespace-nowrap">
            <Route shipment={s} />
          </td>
          <td>
            <JourneyMini shipment={s} />
            <span className="mt-1.5 block">
              <StatusBadge status={s.status} direction={s.direction} />
            </span>
          </td>
          <td>{shipmentHolder(s)}</td>
          <td className="font-semibold tabular-nums">{amountText(s.codAmount)}</td>
          <td className="text-muted">
            <Remark shipment={s} />
          </td>
        </tr>
      ))}
    </Table>
  );
}

function Route({ shipment }: { shipment: ShipmentSummary }) {
  return (
    <>
      <span className="flex items-center gap-2">
        {shipment.originBranchName}
        <ArrowLeft aria-label="إلى" className="size-4 text-muted" />
        {shipment.destinationBranchName ?? <span className="text-bad">بلا منطقة</span>}
      </span>
      {shipment.areaName && <span className="block text-xs text-muted">{shipment.areaName}</span>}
    </>
  );
}

function Remark({ shipment: s }: { shipment: ShipmentSummary }) {
  const idle = Date.now() - Date.parse(s.statusChangedAt);
  if (!FINAL_STATUSES.includes(s.status) && idle > LATE_HOURS * 3_600_000) {
    return <span className="text-bad">بلا حركة منذ {formatMoment(s.statusChangedAt)}</span>;
  }
  if (s.failureReason) return FAILURE_REASONS[s.failureReason];
  if (s.postponedTo) return `مؤجلة إلى ${formatDate(s.postponedTo)}`;
  if (s.attempts > 1) return `المحاولة ${formatNumber(s.attempts)}`;
  return formatMoment(s.statusChangedAt);
}
