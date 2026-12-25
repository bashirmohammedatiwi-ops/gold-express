/** تعويض التاجر: مقترح، ثم موافقة، ثم جواب التاجر، ثم يدخل مستحقه */
import { z } from "zod";
import { SCOPES } from "../access.ts";
import { COMPENSATION_BASIS_CODES, COMPENSATION_REASON_CODES } from "../compensation.ts";
import { amount, id, text } from "./fields.ts";

export const COMPENSATION_STATUSES = {
  proposed: "ينتظر الموافقة",
  approved: "ينتظر جواب التاجر",
  objected: "اعترض التاجر",
  paid: "دخل مستحق التاجر",
  rejected: "رُفض",
  taken_back: "عادت الشحنة واسترد مبلغها",
} as const;
export type CompensationStatus = keyof typeof COMPENSATION_STATUSES;
export const COMPENSATION_STATUS_CODES = Object.keys(COMPENSATION_STATUSES) as [
  CompensationStatus,
  ...CompensationStatus[],
];

export const COMPENSATION_STEPS = {
  approve: "أوافق",
  reject: "أرفض",
  accept: "قبل التاجر",
  object: "اعترض التاجر",
  revise: "أعدّه بمبلغ آخر",
  take_back: "استرجعها التاجر ويعيد المبلغ",
  keep: "احتفظ بالمبلغ والبضاعة لنا",
} as const;
export type CompensationStep = keyof typeof COMPENSATION_STEPS;
export const COMPENSATION_STEP_CODES = Object.keys(COMPENSATION_STEPS) as [
  CompensationStep,
  ...CompensationStep[],
];

const why = text(1000, 3);
export const compensationBody = z.object({
  reason: z.enum(COMPENSATION_REASON_CODES, "اختر ما حدث"),
  basis: z.enum(COMPENSATION_BASIS_CODES, "اختر كيف حُسب"),
  amount: amount.min(250, "أقل تعويض 250 د.ع"),
  /** حادث واحد لعدة شحنات، فيوافق عليه شخصان */
  isMass: z.boolean(),
  note: why,
});
export const compensationStepBody = z.object({
  step: z.enum(COMPENSATION_STEP_CODES),
  note: why,
  /** مع revise وحدها */
  amount: amount.min(250, "أقل تعويض 250 د.ع").optional(),
  basis: z.enum(COMPENSATION_BASIS_CODES).optional(),
});

export const compensationSchema = z.object({
  id,
  caseId: id,
  number: z.string(),
  merchantId: id,
  merchantName: z.string(),
  branchName: z.string(),
  status: z.enum(COMPENSATION_STATUS_CODES),
  reason: z.enum(COMPENSATION_REASON_CODES),
  basis: z.enum(COMPENSATION_BASIS_CODES),
  /** null ما دام النظام لا يعرف قيمتها */
  amount: z.number().int().nullable(),
  /** ما دخل مستحق التاجر حتى الآن */
  paidAmount: z.number().int(),
  note: z.string(),
  /** null إذا طلبه النظام عند إعلان الضياع */
  proposedByName: z.string().nullable(),
  proposedAt: z.string(),
  /** أدنى نطاق يكفي، وكم شخصاً */
  neededScope: z.enum(SCOPES),
  neededPeople: z.number().int(),
  approvedBy: z.array(z.string()),
  approvedAt: z.string().nullable(),
  /** يدخل مستحق التاجر في هذا الموعد ولو لم يجب */
  payBy: z.string().nullable(),
  paidAt: z.string().nullable(),
  /** كم مرة اعترض عليه التاجر */
  round: z.number().int(),
  steps: z.array(z.enum(COMPENSATION_STEP_CODES)),
});
export type Compensation = z.infer<typeof compensationSchema>;
export const COMPENSATION_VIEWS = ["waiting", "answer", "done"] as const;
export const compensationListQuery = z.object({
  view: z.enum(COMPENSATION_VIEWS),
  branchId: z.coerce.number().int().positive().optional(),
  cursor: z.coerce.number().int().positive().optional(),
});
export const compensationListSchema = z.object({
  items: z.array(compensationSchema),
  nextCursor: z.number().int().nullable(),
});
