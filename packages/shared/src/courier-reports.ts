/** ما يبلّغ عنه المندوب من هاتفه: خطر عليه، أو شيء فقده، أو مركبة تعطلت. كل بلاغ يفتح قضيته */
import type { CaseKind } from "./problems.ts";

interface ReportRule {
  label: string;
  case: CaseKind;
  /** المندوب واقف ينتظر من يكلمه، فيبقى أمام الفرع حتى يرد */
  waits?: true;
}

export const COURIER_REPORTS = {
  danger: { label: "حادث أو خطر عليّ", case: "courier_in_danger", waits: true },
  lost: { label: "فقدت شحنة", case: "missing" },
  cash: { label: "فقدت نقداً", case: "cash_lost" },
  vehicle: { label: "المركبة تعطلت", case: "vehicle_broken", waits: true },
} as const satisfies Record<string, ReportRule>;
export type CourierReportKind = keyof typeof COURIER_REPORTS;
export const COURIER_REPORT_KINDS = Object.keys(COURIER_REPORTS) as [
  CourierReportKind,
  ...CourierReportKind[],
];
export const COURIER_REPORT_LABELS = Object.fromEntries(
  COURIER_REPORT_KINDS.map((kind) => [kind, COURIER_REPORTS[kind].label]),
) as Record<CourierReportKind, string>;

export const reportOf = (kind: CourierReportKind): ReportRule => COURIER_REPORTS[kind];
/** وما لم تُفتح له قضية يحتاج أيضاً من ينظر فيه */
export const WAITING_REPORTS = COURIER_REPORT_KINDS.filter((kind) => reportOf(kind).waits);
