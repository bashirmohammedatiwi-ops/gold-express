import { REPORT_ROWS } from "@dahab/shared";
import clsx from "clsx";
import Link from "next/link";
import type { ReactNode } from "react";
import { Pages, Table, textLink } from "@/components/ui";
import { formatNumber, formatShare, formatSpan } from "@/lib/format";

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
  if (value === 0) {
    return (
      <span data-none className="text-muted tabular-nums">
        0
      </span>
    );
  }
  const look = clsx("tabular-nums", isAlert && "text-bad!");
  if (!href) return <span className={look}>{text}</span>;
  return (
    <Link href={href} className={clsx(textLink, look)}>
      {text}
    </Link>
  );
}

/** نسبة ومعها طولها، فتُقارن الصفوف بنظرة. الشرطة لما لم ينته فيه شيء بعد */
export const ShareBar = ({ value }: { value: number | null }) => (
  <span data-none={value === null || undefined} className="inline-grid min-w-20 gap-1 tabular-nums">
    {formatShare(value)}
    {value !== null && (
      <span aria-hidden className="h-1 rounded-pill bg-sand">
        <span className="block h-full rounded-pill bg-brand" style={{ width: `${value * 100}%` }} />
      </span>
    )}
  </span>
);

/** الوسيط ومن كم حُسب: ثلاث شحنات لا تقول شيئاً عن أحد */
export function Median({
  value,
  sample,
  unit,
}: {
  value: number | null;
  sample: number;
  unit: "hour" | "minute";
}) {
  if (value === null) {
    return (
      <span data-none className="text-muted">
        -
      </span>
    );
  }
  return (
    <span className="tabular-nums">
      {formatSpan(unit === "hour" ? value * 60 : value)}
      <span className="block text-xs text-muted">من {formatNumber(sample)}</span>
    </span>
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
      <td
        key={label}
        // على الهاتف لا يُقرأ عمود كامل، فالصفر سطر لا يقول شيئاً
        className={clsx("max-md:has-[[data-none]]:hidden", index === 0 && "min-w-36 font-semibold")}
      >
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

/** لا يظهر لما تكفيه صفحة واحدة */
export function Pager({
  page,
  rows,
  onChange,
}: {
  /** كما في الرابط. فارغ: الأولى */
  page: string;
  rows: number;
  onChange: (page: string) => void;
}) {
  if (rows <= REPORT_ROWS) return null;
  return (
    <Pages
      page={Number(page) || 1}
      size={REPORT_ROWS}
      total={rows}
      onChange={(next) => onChange(String(next))}
    />
  );
}
