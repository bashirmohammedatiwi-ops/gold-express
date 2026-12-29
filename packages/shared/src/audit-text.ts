/** سطر السجل مكتوباً للقارئ */
import { AUDIT_FIELD_LABELS, AUDIT_HIDDEN_FIELDS } from "./audit-fields.ts";
import {
  CARRIER_LINKS,
  CARRIER_PAY_WAYS,
  CARRIER_SYSTEMS,
  type CarrierVerdict,
} from "./carriers.ts";
import { WAITING_FOR } from "./case-stages.ts";
import { GOODS_ACTIONS } from "./company-goods.ts";
import type { AuditEntry } from "./contracts/audit.ts";
import { CASE_DECISION_LABELS, CASE_OUTCOMES, CASE_STEPS } from "./contracts/cases.ts";
import { EXPENSE_CATEGORIES } from "./contracts/expenses.ts";
import { OPENING_DECISION_LABELS } from "./contracts/opening-balances.ts";
import { OPENING_CALL_LABELS } from "./contracts/openings.ts";
import { PAYOUT_METHOD_LABELS } from "./contracts/payouts.ts";
import { TICKET_STEPS } from "./contracts/tickets.ts";
import { formatDate, formatDateTime, formatNumber } from "./format.ts";
import { GOVERNORATES } from "./governorates.ts";
import { OFFICE_NUMBERS } from "./opening.ts";
import { COMMISSION_WAY_LABELS } from "./partners.ts";
import { TICKET_PRIORITIES, TICKET_RATINGS, TICKET_TOPICS } from "./tickets.ts";

export interface Change {
  field: string;
  label: string;
  /** null لما أُضيف ولم يكن له قيمة سابقة */
  before: string | null;
  after: string;
}

const EMPTY = "فارغ";
/** يكتبه السيرفر مكان مبلغ لا يراه هذا القارئ قبل عدّه */
export const AUDIT_AMOUNT_HIDDEN = "مخفي عنك حتى يُعدّ النقد";

const labelsOf = (rules: Record<string, { label: string }>): Record<string, string> =>
  Object.fromEntries(Object.entries(rules).map(([code, { label }]) => [code, label]));
const VERDICTS: Record<CarrierVerdict, string> = { ours: "رقمنا", theirs: "رقم الشركة" };
/** ما يُحفظ رمزاً لا كلاماً. رمز غير معروف يُكتب كما هو، فلا يختفي من السجل شيء */
const CODES: Record<string, Record<string, string>> = {
  action: GOODS_ACTIONS,
  category: EXPENSE_CATEGORIES,
  code: OFFICE_NUMBERS,
  decision: { ...OPENING_DECISION_LABELS, ...CASE_DECISION_LABELS },
  governorate: GOVERNORATES,
  link: labelsOf(CARRIER_LINKS),
  method: PAYOUT_METHOD_LABELS,
  outcome: CASE_OUTCOMES,
  priority: labelsOf(TICKET_PRIORITIES),
  rating: TICKET_RATINGS,
  result: OPENING_CALL_LABELS,
  step: { ...CASE_STEPS, ...TICKET_STEPS },
  system: CARRIER_SYSTEMS,
  topic: labelsOf(TICKET_TOPICS),
  verdict: VERDICTS,
  waitingFor: WAITING_FOR,
  way: CARRIER_PAY_WAYS,
  commissionWay: COMMISSION_WAY_LABELS,
};
const INSTANT = /^\d{4}-\d{2}-\d{2}T/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** أرقام تُعرّف شيئاً ولا تُعدّ */
const NAMES_A_THING = new Set(["payout", "reconciliation", "activation", "id"]);

function auditValue(field: string, value: unknown): string {
  if (value === null || value === undefined || value === "") return EMPTY;
  if (typeof value === "boolean") {
    if (field === "isActive") return value ? "يعمل" : "لا يعمل";
    return value ? "نعم" : "لا";
  }
  if (typeof value === "number") {
    return NAMES_A_THING.has(field) ? String(value) : formatNumber(value);
  }
  if (typeof value === "string") {
    if (INSTANT.test(value)) return formatDateTime(value);
    if (DAY.test(value)) return formatDate(value);
    return CODES[field]?.[value] ?? value;
  }
  if (Array.isArray(value)) return value.map((one) => auditValue(field, one)).join("، ") || EMPTY;
  return partsOf(value as Record<string, unknown>);
}

/** شيء كامل داخل السطر، مثل شحنة أُدخلت مع القرار: ما نعرف اسمه منه وحده */
const partsOf = (value: Record<string, unknown>): string =>
  Object.entries(value)
    .filter(([field, one]) => AUDIT_FIELD_LABELS[field] && one !== null && one !== "")
    .map(([field, one]) => `${AUDIT_FIELD_LABELS[field]}: ${auditValue(field, one)}`)
    .join("، ") || EMPTY;

/** ما أُضيف فارغاً لا يُكتب. وما حُذف يُكتب ما كان */
export const auditChanges = ({ before, after }: Pick<AuditEntry, "before" | "after">): Change[] =>
  Object.keys(after ?? before ?? {})
    .filter((field) => !AUDIT_HIDDEN_FIELDS.includes(field))
    .map((field) => ({
      field,
      label: AUDIT_FIELD_LABELS[field] ?? field,
      before:
        before && after && after[field] !== AUDIT_AMOUNT_HIDDEN
          ? auditValue(field, before[field])
          : null,
      after: auditValue(field, (after ?? before)?.[field]),
    }))
    .filter(({ before: was, after: now }) => was !== null || now !== EMPTY);

/** ما بعد اسم الحقل في الجملة: «الأجرة: كانت 5,000، وصارت 4,000» */
export function changeInWords({ before, after }: Pick<Change, "before" | "after">): string {
  if (before === null) return after;
  if (before === EMPTY) return `لم يكن مكتوباً، وصار ${after}`;
  return after === EMPTY ? `كان ${before}، ومُسح` : `من ${before} إلى ${after}`;
}
