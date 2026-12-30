/** إقفال نقد المندوب: العدّ أولاً، ثم يظهر المطلوب والفرق */
import { z } from "zod";
import { NOTES } from "../notes.ts";
import { dayText, id, idText, optionalText } from "./fields.ts";

/** المال المطلوب لا يظهر قبل تثبيت العدّ، فلا يكتب أحد الرقم الذي يتوقعه النظام */
export const CLOSING_ANSWERS = ["agreed", "recount"] as const;
export type ClosingAnswer = (typeof CLOSING_ANSWERS)[number];
export const CLOSING_ANSWER_LABELS: Record<ClosingAnswer, string> = {
  agreed: "أكد المندوب العدّ",
  recount: "طلب المندوب إعادة العدّ",
};

export const noteCounts = z
  .object(
    Object.fromEntries(
      NOTES.map((note) => [`${note}`, z.number().int().min(0).max(100_000)]),
    ) as Record<`${(typeof NOTES)[number]}`, z.ZodNumber>,
  )
  .partial();

export const DESK_STATES = ["counted", "waiting", "out", "closed"] as const;
export type DeskState = (typeof DESK_STATES)[number];
export const DESK_STATE_LABELS: Record<DeskState, string> = {
  counted: "عليه فرق",
  waiting: "ينتظر العدّ",
  out: "لم ينتهِ يومه",
  closed: "استُلم نقده",
};

/** سطر في قائمة اليوم. لا مبلغ فيه قبل الإقفال */
export const deskRowSchema = z.object({
  courierId: z.uuid(),
  courierName: z.string(),
  state: z.enum(DESK_STATES),
  /** يعمل تحته، فنقده يُعدّ معه */
  mainName: z.string().nullable(),
  /** انتهى يومه هو، ومن تحته لم ينتهِ يومه بعد */
  waitsFor: z.object({ courierId: z.uuid(), courierName: z.string() }).nullable(),
  closingId: id.nullable(),
  closedAt: z.string().nullable(),
  counted: z.number().int().nullable(),
  difference: z.number().int().nullable(),
});
export type DeskRow = z.infer<typeof deskRowSchema>;
export const deskQuery = z.object({ branchId: idText });

/** في فرع يعمل بنظامين: هل عُدّ نقد القديم في الجلسة نفسها، وأمام من */
export const oldSystemCountSchema = z.object({
  isCounted: z.boolean(),
  witnessName: z.string().nullable(),
});
export type OldSystemCount = z.infer<typeof oldSystemCountSchema>;
export const oldSystemCountBody = z
  .object({ isCounted: z.boolean(), witnessName: optionalText(80) })
  .refine(({ isCounted, witnessName }) => !isCounted || (witnessName?.length ?? 0) >= 3, {
    path: ["witnessName"],
    message: "اكتب اسم من حضر عدّه",
  });

export const cashCountSchema = z.object({
  notes: noteCounts,
  total: z.number().int(),
  countedByName: z.string(),
  at: z.string(),
  /** null إذا لم يكن في الفرع نظام قديم وقتها */
  oldSystem: oldSystemCountSchema.nullable(),
});

export type CashCount = z.infer<typeof cashCountSchema>;

export const cashClosingSchema = z.object({
  id,
  courierId: z.uuid(),
  courierName: z.string(),
  branchName: z.string(),
  cashierName: z.string(),
  startedAt: z.string(),
  counts: z.array(cashCountSchema),
  shipments: z.number().int(),
  /** ما قبضه، وما يأخذه منه عن عمولته، وما يبقى ليسلّمه */
  owed: z.number().int(),
  commission: z.number().int(),
  /** له راتب شهري. يُدفع له وحده، ولا يأخذه من هذا النقد */
  hasSalary: z.boolean(),
  expected: z.number().int(),
  /** المعتمد، أو آخر عدّ قبل الإقفال */
  counted: z.number().int(),
  /** المعدود ناقص المطلوب. السالب نقص */
  difference: z.number().int(),
  answer: z.enum(CLOSING_ANSWERS).nullable(),
  closedAt: z.string().nullable(),
  witnessName: z.string().nullable(),
  note: z.string().nullable(),
  /** متى يحق للمشرف أن يُقفل بلا جواب المندوب */
  answerUntil: z.string().nullable(),
  /** ما يستطيع هذا المستخدم فعله الآن */
  canRecount: z.boolean(),
  canAnswer: z.boolean(),
  canWitness: z.boolean(),
  caseId: id.nullable(),
});
export type CashClosing = z.infer<typeof cashClosingSchema>;

export const cashCountBody = z.object({
  notes: noteCounts,
  oldSystem: oldSystemCountBody.nullable().optional(),
});
export type CountInput = z.output<typeof cashCountBody>;
/** null لأول عدّ. إصدارات الهاتف الأقدم لا ترسل صورة المحضر التي رأتها. */
const closingReview = z.object({
  id,
  counts: z.number().int().positive(),
  answer: z.enum(CLOSING_ANSWERS).nullable(),
});
export const courierCountBody = cashCountBody.extend({
  review: closingReview.nullable().optional(),
});
export type CourierCountInput = z.output<typeof courierCountBody>;
export const closingAnswerBody = z.object({ answer: z.enum(CLOSING_ANSWERS) });
export const closingWitnessBody = z.object({
  note: optionalText(400),
  review: closingReview.optional(),
});

export const closingListQuery = z.object({
  branchId: idText.optional(),
  courierId: z.uuid().optional(),
  /** ما بقي فيه فرق بعد العدّ وحده. لتقرير المندوبين */
  differs: z.stringbool().optional(),
  closedFrom: dayText.optional(),
  closedTo: dayText.optional(),
  cursor: idText.optional(),
});
export const closingRowSchema = z.object({
  id,
  courierName: z.string(),
  branchName: z.string(),
  cashierName: z.string(),
  closedAt: z.string(),
  shipments: z.number().int(),
  owed: z.number().int(),
  commission: z.number().int(),
  counted: z.number().int(),
  difference: z.number().int(),
});
export type ClosingRow = z.infer<typeof closingRowSchema>;
export const closingListSchema = z.object({
  items: z.array(closingRowSchema),
  nextCursor: z.number().int().nullable(),
});
