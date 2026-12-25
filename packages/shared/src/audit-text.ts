/** سطر السجل مكتوباً للقارئ */
import { AUDIT_FIELD_LABELS } from "./audit-actions.ts";
import type { AuditEntry } from "./contracts/audit.ts";
import { formatDateTime } from "./format.ts";

export interface Change {
  field: string;
  label: string;
  /** null لما أُضيف ولم يكن له قيمة سابقة */
  before: string | null;
  after: string;
}

const INSTANT = /^\d{4}-\d{2}-\d{2}T/;
function auditValue(field: string, value: unknown): string {
  if (typeof value === "string" && INSTANT.test(value)) return formatDateTime(value);
  if (typeof value === "boolean") {
    if (field === "isActive") return value ? "فعال" : "متوقف";
    return value ? "نعم" : "لا";
  }
  return value === null || value === undefined ? "فارغ" : String(value);
}

export const auditChanges = ({ before, after }: Pick<AuditEntry, "before" | "after">): Change[] =>
  Object.entries(after ?? {})
    .filter(([, value]) => before !== null || value !== null)
    .map(([field, value]) => ({
      field,
      label: AUDIT_FIELD_LABELS[field] ?? field,
      before: before && auditValue(field, before[field]),
      after: auditValue(field, value),
    }));
