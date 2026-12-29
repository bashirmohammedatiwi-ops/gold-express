import clsx from "clsx";
import Link from "next/link";
import type { ReactNode } from "react";
import { Table, textLink } from "@/components/ui";
import { formatNumber } from "@/lib/format";

/** رقم يفتح ما يعدّه. الصفر لا قائمة وراءه */
export function Count({
  value,
  href,
  isAlert = false,
}: {
  value: number;
  href?: string | undefined;
  isAlert?: boolean;
}) {
  const text = formatNumber(value);
  if (value === 0) return <span className="text-muted tabular-nums">0</span>;
  const look = clsx("tabular-nums", isAlert && "text-bad!");
  if (!href) return <span className={look}>{text}</span>;
  return (
    <Link href={href} className={clsx(textLink, look)}>
      {text}
    </Link>
  );
}

export interface ReportColumn<Row> {
  label: string;
  cell: (row: Row) => ReactNode;
}

/** أول عمود اسم الصف. وصف المجاميع بالأعمدة نفسها، فلا يُكتب العمود مرتين */
export function ReportTable<Row>({
  columns,
  rows,
  keyOf,
  total,
}: {
  columns: readonly ReportColumn<Row>[];
  rows: readonly Row[];
  keyOf: (row: Row) => string | number;
  /** بلا مجموع حين يكون الصف واحداً */
  total?: Row | undefined;
}) {
  const cells = (row: Row, isTotal = false) =>
    columns.map(({ label, cell }, index) => (
      <td key={label} className={clsx(index === 0 && "min-w-36 font-semibold")}>
        {isTotal && index === 0 ? "المجموع" : cell(row)}
      </td>
    ));
  return (
    <Table
      head={columns.map(({ label }) => label)}
      foot={total && rows.length > 1 && <tr>{cells(total, true)}</tr>}
    >
      {rows.map((row) => (
        <tr key={keyOf(row)}>{cells(row)}</tr>
      ))}
    </Table>
  );
}
