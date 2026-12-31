import {
  DELIVERED_STATUSES,
  GOVERNORATES,
  holderText,
  type ListedShipment,
  MOST_BULK,
  moneyText,
  parcelText,
  reasonShown,
  SHIPMENT_COLUMNS,
  type ShipmentColumn,
} from "@dahab/shared";
import Link from "next/link";
import { memo } from "react";
import { Table } from "@/components/ui";
import { amountText, formatMoment, formatNumber, namedDay } from "@/lib/format";
import { COLUMN_CELLS, isLate } from "./column-cells";
import { JourneyMini, StatusBadge } from "./journey";

interface TableProps {
  disabled: boolean;
  shipments: ListedShipment[];
  /** بلا اختيار: القائمة الأساسية */
  columns: readonly ShipmentColumn[];
  /** null: لا تحديد الآن */
  selected: ReadonlySet<string> | null;
  onSelect: (numbers: string[], on: boolean) => void;
}

/** قائمة الشحنات، بأعمدتها الأساسية أو بما اختاره. مع التحديد يظهر مربع أمام كل واحدة */
export function ShipmentTable({ shipments, columns, selected, onSelect, disabled }: TableProps) {
  const head =
    columns.length > 0
      ? columns.map((code) => SHIPMENT_COLUMNS[code])
      : ["التاجر", "إلى", "أين وصلت", "الآن", "المبلغ (د.ع)"];
  return (
    <Table head={["الزبون", ...head]}>
      {shipments.map((s) => (
        <ShipmentRow
          key={s.number}
          s={s}
          columns={columns}
          checked={selected?.has(s.number)}
          disabled={
            !!selected && (disabled || (!selected.has(s.number) && selected.size >= MOST_BULK))
          }
          onSelect={onSelect}
        />
      ))}
    </Table>
  );
}

const ShipmentRow = memo(function ShipmentRow({
  s,
  columns,
  checked,
  disabled,
  onSelect,
}: Pick<TableProps, "columns" | "disabled" | "onSelect"> & {
  s: ListedShipment;
  checked: boolean | undefined;
}) {
  return (
    <tr className={checked ? "relative bg-brand-tint" : "relative hover:bg-sand/60"}>
      <td>
        <span className="flex items-center gap-3">
          {checked !== undefined && (
            <input
              type="checkbox"
              aria-label={`تحديد ${s.number}`}
              checked={checked}
              disabled={disabled}
              onChange={(event) => onSelect([s.number], event.target.checked)}
              className="relative z-10 size-6 shrink-0 accent-brand"
            />
          )}
          {/* الصف كله يفتحها */}
          <Link
            prefetch={false}
            href={`/shipments/${s.number}`}
            className="min-w-0 after:absolute after:inset-0"
          >
            <b className="block font-semibold wrap-anywhere">{s.recipientName ?? "بلا اسم"}</b>
            <span className="text-xs text-muted tabular-nums">
              <bdi dir="ltr">{s.number}</bdi>
              {s.parcel && `، ${parcelText(s.parcel)}`}
            </span>
          </Link>
        </span>
      </td>
      {columns.length > 0 ? (
        columns.map((code) => <td key={code}>{COLUMN_CELLS[code](s)}</td>)
      ) : (
        <MainCells shipment={s} />
      )}
    </tr>
  );
});

function MainCells({ shipment: s }: { shipment: ListedShipment }) {
  return (
    <>
      <td>{s.storeName ?? s.merchantName}</td>
      <td>
        <Destination shipment={s} />
      </td>
      {/* على الهاتف الحالة تحته تقول أين وصلت، والبطاقة الأقصر تُري شحنات أكثر */}
      <td className="max-md:hidden">
        <JourneyMini shipment={s} />
      </td>
      <td data-alone>
        <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
          <StatusBadge status={s.status} direction={s.direction} />
          {holderText(s)}
        </span>
        <span className="inline-block text-xs text-muted max-md:ms-2 md:block">
          <Remark shipment={s} />
        </span>
      </td>
      <td data-beside className="font-semibold tabular-nums">
        {amountText(s.codAmount)}
      </td>
    </>
  );
}

function Destination({ shipment: s }: { shipment: ListedShipment }) {
  return (
    <>
      {GOVERNORATES[s.governorate]}، {s.areaName ?? <span className="text-bad">بلا منطقة</span>}
      {s.originBranchName !== s.destinationBranchName && (
        <span className="text-xs text-muted md:block"> من {s.originBranchName}</span>
      )}
    </>
  );
}

function Remark({ shipment: s }: { shipment: ListedShipment }) {
  if (isLate(s)) {
    return <span className="text-bad">بلا حركة منذ {formatMoment(s.statusChangedAt)}</span>;
  }
  if (s.failureReason) return reasonShown(s);
  if (s.postponedTo) return `مؤجلة إلى ${namedDay(s.postponedTo)}`;
  const money = DELIVERED_STATUSES.includes(s.status as never) && moneyText(s.money);
  if (money) return `${formatMoment(s.statusChangedAt)}، مالها ${money}`;
  if (s.attempts > 1) return `المحاولة ${formatNumber(s.attempts)}`;
  return formatMoment(s.statusChangedAt);
}
