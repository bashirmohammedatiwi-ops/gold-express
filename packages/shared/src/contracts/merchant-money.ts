/** مال التاجر من تطبيقه: كم يسحب، وأين الباقي، وطلبه وكشوفه، وإلى من يصل */
import { z } from "zod";
import { DUE_KINDS } from "../money.ts";
import { amount, id, idText, instant, text } from "./fields.ts";
import { ownerProof } from "./merchant-team.ts";
import {
  DUE_KIND_LABELS,
  DUE_PLACES,
  PAYOUT_METHODS,
  PAYOUT_REFUSALS,
  PAYOUT_STATUSES,
  type PayoutMethod,
  type PayoutRefusal,
  type PayoutStatus,
} from "./payouts.ts";

/** حالة الدفعة بكلام التاجر */
export const OWN_PAYOUT_LABELS: Record<PayoutStatus, string> = {
  requested: "أُرسل",
  reviewed: "قيد الموافقة",
  approved: "وافقنا",
  out: "في الطريق إليك",
  paid: "مدفوع",
  rejected: "مرفوض",
  cancelled: "ملغى",
};
export const OWN_METHOD_LABELS: Record<PayoutMethod, string> = {
  at_branch: "تستلمه من الفرع",
  sent: "نرسله إليك",
};
export const OWN_DUE_LABELS: typeof DUE_KIND_LABELS = {
  ...DUE_KIND_LABELS,
  compensation_returned: "تعويض أعدته إلينا",
  difference_returned: "فرق أعدته إلينا",
  partner_commission: "عمولتك عن شحنة تاجرك",
};

/** ما يقوله الرفض للتاجر. الشك فيه لا يصله من شاشة */
export const OWN_PAYOUT_REFUSALS: Record<PayoutRefusal, string> = {
  ...PAYOUT_REFUSALS,
  fraud_case: "يحتاج مراجعة، اتصل بفرعك",
};

const sum = z.number().int();
export const ownPayoutSchema = z.object({
  id,
  status: z.enum(PAYOUT_STATUSES),
  method: z.enum(PAYOUT_METHODS),
  amount: sum,
  lineCount: sum,
  /** ما قبضناه من زبائنه، وأجرتنا منه */
  cash: sum,
  fee: sum,
  at: instant,
  /** آخر موعد لردنا، ما دام ينتظره */
  replyBy: instant.nullable(),
  paidAt: instant.nullable(),
  /** من فريقه. null لكشف أعددناه نحن */
  askedByName: z.string().nullable(),
  receiverName: z.string().nullable(),
  /** لماذا رُفض أو أُلغي */
  reason: z.string().nullable(),
  /** خرج طالبه من عمله، فلا يُدفع حتى يؤكده صاحب الحساب قبل هذا الوقت */
  ownerBy: instant.nullable(),
  mayCancel: z.boolean(),
  mayConfirm: z.boolean(),
});
export type OwnPayout = z.infer<typeof ownPayoutSchema>;

/** إلى من يخرج ماله. لا يغيّرها إلا صاحب الحساب برمز */
export const payoutDestinationSchema = z.object({
  method: z.enum(PAYOUT_METHODS),
  /** أسماء من يستلم. فارغة ما دام لم يسجل أحداً */
  receivers: z.array(z.string()),
  /** تغيرت قبل قليل، فلا يخرج مال قبل هذا الوقت */
  heldUntil: instant.nullable(),
  /** ما طلبه وينتظر موافقة الإدارة العامة. لا يخرج مال قبلها */
  waiting: z.object({ method: z.enum(PAYOUT_METHODS), receivers: z.array(z.string()) }).nullable(),
});
export type PayoutDestination = z.infer<typeof payoutDestinationSchema>;

/** كل المستحق = يسحبه الآن + ينتظر النقد + قيد التحقق + محجوز − ما عليه */
export const ownMoneySchema = z.object({
  available: sum,
  waiting: sum,
  held: sum,
  reserved: sum,
  owes: sum,
  due: sum,
  /** شحنات لم تُسلَّم بعد. لا تدخل في المستحق */
  expected: sum,
  branchName: z.string(),
  /** أقل ما يُطلب */
  minimum: sum,
  /** متى نرد إذا طلب الآن */
  replyBy: instant,
  open: ownPayoutSchema.nullable(),
  destination: payoutDestinationSchema,
  /** يُدفع له عند التسليم قبل وصول النقد، حتى هذا السقف. null لغيره */
  early: z.object({ ceiling: sum, used: sum, isPaused: z.boolean() }).nullable(),
  /** شريك يستلم ماله عنه، فلا يطلبه هو. null لمن يستلمه بنفسه */
  payeeName: z.string().nullable(),
});
export type OwnMoney = z.infer<typeof ownMoneySchema>;

export const ownDueSchema = z.object({
  id,
  at: instant,
  kind: z.enum(DUE_KINDS),
  number: z.string(),
  /** سبب رصيد قديم ليس عن شحنة */
  note: z.string().nullable(),
  merchantId: id,
  /** لمن هي في كشف شريك يستلم عن تجاره. null للباقين */
  merchantName: z.string().nullable(),
  recipientName: z.string().nullable(),
  cash: sum,
  fee: sum,
  amount: sum,
  place: z.enum(DUE_PLACES),
});
export type OwnDue = z.infer<typeof ownDueSchema>;
export const ownDueListQuery = z.object({
  place: z.enum(DUE_PLACES).optional(),
  /** opening لكشف رصيده القديم وحده */
  kind: z.enum(DUE_KINDS).optional(),
  /** أسطر كشف واحد */
  payoutId: idText.optional(),
  cursor: idText.optional(),
});
export const ownDueListSchema = z.object({
  items: z.array(ownDueSchema),
  nextCursor: z.number().int().nullable(),
});
export type OwnDueList = z.infer<typeof ownDueListSchema>;

export const ownPayoutListQuery = z.object({ cursor: idText.optional() });
export const ownPayoutListSchema = z.object({
  items: z.array(ownPayoutSchema),
  nextCursor: z.number().int().nullable(),
});
export type OwnPayoutList = z.infer<typeof ownPayoutListSchema>;

/** ما سيصله فعلاً إذا طلب هذا المبلغ، قبل أن يرسل */
export const payoutOfferQuery = z.object({ amount: z.coerce.number().pipe(amount) });
export const payoutOfferSchema = z.object({
  amount: sum,
  lineCount: sum,
  /** أقل مبلغ ممكن، إذا لم تناسب ما كتبه أي شحنة */
  smallest: sum,
});
export type PayoutOffer = z.infer<typeof payoutOfferSchema>;

export const ownPayoutBody = z
  .object({
    requestId: z.uuid(),
    /** null كل ما يمكن سحبه */
    amount: amount.nullable(),
    method: z.enum(PAYOUT_METHODS),
  })
  .strict();
export const MOST_RECEIVERS = 3;
export const payoutDestinationBody = z
  .object({
    method: z.enum(PAYOUT_METHODS),
    receivers: z
      .array(text(120, 5))
      .min(1, "اكتب اسم من يستلم كما في هويته")
      .max(MOST_RECEIVERS, `أكثر ما يُسجل ${MOST_RECEIVERS} أسماء`),
    code: ownerProof,
  })
  .strict();
