/** حساب التاجر: ما يستحقه وما يمكن دفعه الآن، ودفعاته من الطلب إلى الاستلام */
import { z } from "zod";
import { DUE_KINDS } from "../money.ts";
import { amount, id, idText, optionalText, searchText, text } from "./fields.ts";

/**
 * كل دينار لم يُدفع في خانة واحدة:
 * المستحق = ينتظر المال + محجوز في دفعة + يمكن دفعه − ما عليه.
 */
export const merchantBalanceSchema = z.object({
  /** null مع المنتظر لمن يعدّ نقد المندوبين */
  due: z.number().int().nullable(),
  /** سُلّمت، ونقدها ما زال بذمة المندوب */
  waiting: z.number().int().nullable(),
  /** أوقفته قضية مفتوحة حتى تُحسم */
  held: z.number().int().nullable(),
  reserved: z.number().int(),
  available: z.number().int(),
  owes: z.number().int(),
  /** شحنات لم تُسلَّم بعد. لا تدخل في المستحق */
  expected: z.number().int(),
  openPayoutId: id.nullable(),
  /** شريك يستلم ماله عنه، فلا دفعة باسمه. null لمن يستلمه بنفسه */
  payeeName: z.string().nullable(),
});
export type MerchantBalance = z.infer<typeof merchantBalanceSchema>;

export const DUE_PLACES = ["waiting", "held", "available", "reserved", "paid"] as const;
export type DuePlace = (typeof DUE_PLACES)[number];
export const DUE_PLACE_LABELS: Record<DuePlace, string> = {
  waiting: "ينتظر وصول المال",
  held: "قيد التحقق",
  available: "جاهز للدفع",
  reserved: "محجوز في دفعة",
  paid: "مدفوع",
};
export const DUE_KIND_LABELS: Record<(typeof DUE_KINDS)[number], string> = {
  delivery: "تسليم",
  delivery_undone: "تصحيح تسليم مدفوع",
  delivery_cancelled: "إلغاء تسليم مدفوع",
  return_fee: "أجرة راجع",
  return_paid: "راجع دفع زبونه أجرته",
  compensation: "تعويض",
  fee_refund: "إعادة أجرة",
  compensation_returned: "تعويض أعاده التاجر",
  difference_returned: "فرق أعاده التاجر",
  advance_repaid: "تسديد السلفة",
  opening: "من النظام القديم",
  carrier_settled: "تسوية بالصافي مع الشركة",
  partner_commission: "عمولة الشريك عن شحنة تاجره",
};
/** سبب السطر كما يُقرأ. الرصيد القديم له سبب مكتوب إذا لم يكن عن شحنة */
export const dueText = (
  { kind, note }: Pick<Due, "kind" | "note">,
  labels: typeof DUE_KIND_LABELS = DUE_KIND_LABELS,
): string => note ?? labels[kind];
export const dueSchema = z.object({
  id: z.number().int(),
  at: z.string(),
  kind: z.enum(DUE_KINDS),
  /** رقم الشحنة. ورقمها القديم إذا انتهت قبلنا، أو فارغ لرصيد ليس عن شحنة */
  number: z.string(),
  note: z.string().nullable(),
  merchantId: z.number().int(),
  /** لمن هي في كشف شريك. null لمن يستلم ماله بنفسه */
  merchantName: z.string().nullable(),
  recipientName: z.string().nullable(),
  /** ما قبضناه وأجرتنا والصافي للتاجر. null مخفي عمّن يعدّ نقد المندوب حتى يُعدّ */
  cash: z.number().int().nullable(),
  fee: z.number().int(),
  amount: z.number().int().nullable(),
  place: z.enum(DUE_PLACES),
  /** لم يصل نقدها، ويُدفع عنها لأن التاجر «عند التسليم» */
  isEarly: z.boolean(),
  payoutId: id.nullable(),
});
export type Due = z.infer<typeof dueSchema>;
export const dueListQuery = z.object({
  place: z.enum(DUE_PLACES).optional(),
  cursor: z.coerce.number().int().positive().optional(),
});
export const dueListSchema = z.object({
  items: z.array(dueSchema),
  nextCursor: z.number().int().nullable(),
});

export const PAYOUT_STATUSES = [
  "requested",
  "reviewed",
  "approved",
  "out",
  "paid",
  "rejected",
  "cancelled",
] as const;
export type PayoutStatus = (typeof PAYOUT_STATUSES)[number];
export const PAYOUT_STATUS_LABELS: Record<PayoutStatus, string> = {
  requested: "تنتظر المراجعة",
  reviewed: "تنتظر الموافقة",
  approved: "جاهزة للتسليم",
  out: "خرجت مع من يسلّمها",
  paid: "استلمها التاجر",
  rejected: "مرفوضة",
  cancelled: "ملغاة",
};

/** التحويل إلى مصرف أو محفظة يأتي مع تسجيل جهات الدفع في تطبيق التاجر */
export const PAYOUT_METHODS = ["at_branch", "sent"] as const;
export type PayoutMethod = (typeof PAYOUT_METHODS)[number];
export const PAYOUT_METHOD_LABELS: Record<PayoutMethod, string> = {
  at_branch: "يستلمه من الفرع",
  sent: "نرسله إليه",
};

/** نقص النقد ليس سبباً للرفض */
export const PAYOUT_REFUSALS = {
  wrong_lines: "خطأ في الشحنات",
  unconfirmed_receiver: "من يستلم غير مؤكد",
  fraud_case: "قضية احتيال مفتوحة",
} as const;
export type PayoutRefusal = keyof typeof PAYOUT_REFUSALS;
export const PAYOUT_REFUSAL_CODES = Object.keys(PAYOUT_REFUSALS) as [
  PayoutRefusal,
  ...PayoutRefusal[],
];

/** ما يفعله المستخدم بالدفعة الآن */
export const PAYOUT_ACTIONS = [
  "review",
  "approve",
  "reject",
  "hand_over",
  "send",
  "confirm",
  "bring_back",
  "cancel",
] as const;
export type PayoutAction = (typeof PAYOUT_ACTIONS)[number];

export const payoutSchema = z.object({
  id,
  merchantId: id,
  merchantName: z.string(),
  branchId: id,
  branchName: z.string(),
  status: z.enum(PAYOUT_STATUSES),
  method: z.enum(PAYOUT_METHODS),
  amount: z.number().int(),
  lineCount: z.number().int(),
  dueAt: z.string(),
  createdAt: z.string(),
  preparedByName: z.string(),
  reviewedByName: z.string().nullable(),
  firstApprovedByName: z.string().nullable(),
  approvedByName: z.string().nullable(),
  paidByName: z.string().nullable(),
  carrierName: z.string().nullable(),
  receiverName: z.string().nullable(),
  outAt: z.string().nullable(),
  paidAt: z.string().nullable(),
  refusal: z.enum(PAYOUT_REFUSAL_CODES).nullable(),
  note: z.string().nullable(),
  /** رقم الدفعة الملغاة التي جاءت هذه بدلها */
  replacesId: id.nullable(),
  /** فوق حد الفرع، فتلزمها موافقة ثانية من الإقليم أو الإدارة */
  needsSecond: z.boolean(),
  /** طلبها موظف التاجر من تطبيقه */
  isFromApp: z.boolean(),
  /** خرج طالبها من عمله، فلا تتقدم حتى يؤكدها صاحب الحساب قبل هذا الوقت */
  ownerBy: z.string().nullable(),
  actions: z.array(z.enum(PAYOUT_ACTIONS)),
});
export type Payout = z.infer<typeof payoutSchema>;
/** ما يُعرض من شحنات الدفعة. لشريك فيها عشرات الآلاف، وكلها في ملفها */
export const PAYOUT_LINES_SHOWN = 200;
export const payoutDetailSchema = payoutSchema.extend({
  /** أقدمها أولاً */
  lines: z.array(dueSchema),
  /** منها ما لم يصل نقده بعد */
  earlyCount: z.number().int(),
  /** ومنها ما يُخصم من التاجر. ما لم يُعدّ نقده لا يُحسب لمن يعدّه */
  takenCount: z.number().int(),
  /** من سجله التاجر ليستلم. فارغة لمن لم يسجل أحداً */
  receivers: z.array(z.string()),
  /** غيّر جهة الاستلام قبل قليل، فلا يخرج مال قبل هذا الوقت */
  heldUntil: z.string().nullable(),
});
export type PayoutDetail = z.infer<typeof payoutDetailSchema>;

export const PAYOUT_VIEWS = {
  review: ["requested"],
  approve: ["reviewed"],
  hand: ["approved", "out"],
  done: ["paid", "rejected", "cancelled"],
} as const satisfies Record<string, readonly PayoutStatus[]>;
export type PayoutView = keyof typeof PAYOUT_VIEWS;
export const PAYOUT_VIEW_CODES = Object.keys(PAYOUT_VIEWS) as [PayoutView, ...PayoutView[]];
export const PAYOUT_VIEW_LABELS: Record<PayoutView, string> = {
  review: "راجعها",
  approve: "تنتظر الموافقة",
  hand: "سلّمها",
  done: "انتهت",
};
export const payoutListQuery = z.object({
  branchId: idText.optional(),
  merchantId: idText.optional(),
  view: z.enum(PAYOUT_VIEW_CODES).optional(),
  cursor: idText.optional(),
});
export const payoutListSchema = z.object({
  items: z.array(payoutSchema),
  nextCursor: z.number().int().nullable(),
});
export const payoutCountsQuery = z.object({ branchId: idText.optional() });
export const payoutCountsSchema = z.record(
  z.enum(PAYOUT_VIEW_CODES).exclude(["done"]),
  z.number().int(),
);
export type PayoutCounts = z.infer<typeof payoutCountsSchema>;

export const payoutCreateBody = z.object({
  merchantId: id,
  /** null كل الجاهز. الجزء يُجمع من أقدم الشحنات التي لا تزيد عليه */
  amount: amount.nullable(),
  method: z.enum(PAYOUT_METHODS),
});
export const payoutRejectBody = z.object({
  refusal: z.enum(PAYOUT_REFUSAL_CODES, "اختر السبب"),
  note: optionalText(400),
});
export const payoutHandBody = z.object({ receiverName: text(120, 2) });
export const payoutSendBody = z.object({ carrierId: z.uuid("اختر من يحمله") });
export const payoutNoteBody = z.object({ note: text(400, 3) });

/** تجار الفرع الذين لهم مال جاهز، والأكثر أولاً */
export const payableQuery = z.object({ branchId: idText, q: searchText });
export const payableSchema = z.object({
  merchantId: id,
  merchantName: z.string(),
  available: z.number().int(),
  shipments: z.number().int(),
  openPayoutId: id.nullable(),
});
export type Payable = z.infer<typeof payableSchema>;
