import {
  FAILURE_REASONS,
  FINAL_STATUSES,
  GOVERNORATES,
  LATE_HOURS,
  type ShipmentSummary,
} from "@dahab/shared";
import Link from "next/link";
import { Table } from "@/components/ui";
import { amountText, formatDate, formatMoment, formatNumber } from "@/lib/format";
import { JourneyMini, StatusBadge } from "./journey";
import { holderText } from "./turn-of";

/** قائمة الشحنات. حين يُختار «حدد للطباعة» يظهر مربع أمام كل واحدة */
export function ShipmentTable({
  shipments,
  selected,
  onSelect,
}: {
  shipments: ShipmentSummary[];
  /** null: لا تحديد الآن */
  selected: ReadonlySet<string> | null;
  onSelect: (numbers: string[], on: boolean) => void;
}) {
  return (
    <Table head={["الزبون", "التاجر", "إلى", "أين وصلت", "الآن", "المبلغ (د.ع)"]}>
      {shipments.map((s) => (
        <tr key={s.number} className="relative hover:bg-sand/60">
          <td>
            <span className="flex items-center gap-3">
              {selected && (
                <input
                  type="checkbox"
                  aria-label={`تحديد ${s.number}`}
                  checked={selected.has(s.number)}
                  onChange={(event) => onSelect([s.number], event.target.checked)}
                  className="relative z-10 size-6 shrink-0 accent-brand"
                />
              )}
              {/* الصف كله يفتحها */}
              <Link
                href={`/shipments/${s.number}`}
                className="min-w-0 after:absolute after:inset-0"
              >
                <b className="block font-semibold">{s.recipientName ?? "بلا اسم"}</b>
                <bdi dir="ltr" className="text-xs text-muted tabular-nums">
                  {s.number}
                </bdi>
              </Link>
            </span>
          </td>
          <td>{s.storeName ?? s.merchantName}</td>
          <td>
            <Destination shipment={s} />
          </td>
          <td>
            <JourneyMini shipment={s} />
          </td>
          <td className="max-md:basis-full">
            <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
              <StatusBadge status={s.status} direction={s.direction} />
              {holderText(s)}
            </span>
            <span className="block text-xs text-muted">
              <Remark shipment={s} />
            </span>
          </td>
          <td data-beside className="font-semibold tabular-nums">
            {amountText(s.codAmount)}
          </td>
        </tr>
      ))}
    </Table>
  );
}

function Destination({ shipment: s }: { shipment: ShipmentSummary }) {
  return (
    <>
      {GOVERNORATES[s.governorate]}، {s.areaName ?? <span className="text-bad">بلا منطقة</span>}
      {s.originBranchName !== s.destinationBranchName && (
        <span className="text-xs text-muted md:block"> من {s.originBranchName}</span>
      )}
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
