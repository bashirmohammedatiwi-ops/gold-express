/** القضايا: شحنة مفقودة، ونقد ناقص أو زائد، ومندوب انقطع. بقية الأنواع والتعويض في مرحلة المشاكل */
import { z } from "zod";
import { id, idText, optionalText } from "./fields.ts";

export const CASE_KIND_LABELS = {
  missing: "شحنة مفقودة",
  cash_shortage: "نقص في النقد",
  cash_surplus: "زيادة في النقد",
  courier_absent: "مندوب انقطع",
} as const;
export type CaseKind = keyof typeof CASE_KIND_LABELS;
export const CASE_KINDS = Object.keys(CASE_KIND_LABELS) as [CaseKind, ...CaseKind[]];

export const CASE_OUTCOMES = {
  found: "عُثر عليها",
  lost: "أُعلن فقدانها",
  company_bears: "تحملته الشركة",
  employee_bears: "تحمله الموظف",
  cash_found: "وُجد النقد",
  cash_returned: "عاد لصاحبه",
  came_back: "عاد وأقفل نقده",
  settled: "أُقفل حسابه إدارياً",
} as const;
export type CaseOutcome = keyof typeof CASE_OUTCOMES;
export const CASE_OUTCOME_CODES = Object.keys(CASE_OUTCOMES) as [CaseOutcome, ...CaseOutcome[]];

/** قرارات النقد. approve_return موافقة المدير، ثم يصرفها غيره من صندوقه */
export const CASE_DECISIONS = [
  "company_bears",
  "employee_bears",
  "cash_found",
  "approve_return",
  "cash_returned",
  "settle_absent",
] as const;
export type CaseDecision = (typeof CASE_DECISIONS)[number];
export const CASE_DECISION_LABELS: Record<CaseDecision, string> = {
  company_bears: "تتحمله الشركة",
  employee_bears: "يتحمله الموظف",
  cash_found: "وصل النقد إلى صندوقي",
  approve_return: "وافق على إعادته لصاحبه",
  cash_returned: "أعدته لصاحبه من صندوقي",
  settle_absent: "أقفل حسابه إدارياً",
};
export const caseDecisionBody = z.object({
  decision: z.enum(CASE_DECISIONS),
  note: optionalText(400),
});

export const caseSchema = z.object({
  id,
  kind: z.enum(CASE_KINDS),
  /** الشحنة المفقودة، أو التي أُلغي تسليمها وبقي نقدها أمانة */
  number: z.string().nullable(),
  /** ما ظهر فيه فرق النقد: إقفال مندوب، أو نقل نقد، أو جرد صندوق */
  closingId: id.nullable(),
  transferId: id.nullable(),
  boxCheckId: id.nullable(),
  /** null للإدارة العامة */
  branchName: z.string().nullable(),
  /** آخر من كانت بعهدته عند فتح القضية */
  heldByName: z.string(),
  /** null مخفي عمّن يعدّ نقد المنقطع حتى يُعدّ */
  value: z.number().int().nullable(),
  note: z.string(),
  openedByName: z.string(),
  openedAt: z.string(),
  closedAt: z.string().nullable(),
  outcome: z.enum(CASE_OUTCOME_CODES).nullable(),
  decisionNote: z.string().nullable(),
  /** ما يستطيع هذا المستخدم أن يقرره الآن */
  decisions: z.array(z.enum(CASE_DECISIONS)),
});
export type Case = z.infer<typeof caseSchema>;
export const caseListQuery = z.object({
  branchId: idText.optional(),
  open: z.stringbool().optional(),
  kind: z.enum(CASE_KINDS).optional(),
  cursor: idText.optional(),
});
export const caseListSchema = z.object({
  items: z.array(caseSchema),
  nextCursor: z.number().int().nullable(),
});
