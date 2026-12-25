/** نقل النقد: توريد الفرع للإدارة، وتمويلها له، وتسليم صندوق لزميل. العدّ عند الطرفين قبل ظهور المطلوب */
import { z } from "zod";
import { cashCountSchema, noteCounts } from "./cash.ts";
import { amount, id, idText, optionalText, text } from "./fields.ts";

export const TRANSFER_KIND_LABELS = {
  remit: "توريد للإدارة",
  fund: "تمويل من الإدارة",
  handover: "تسليم صندوق",
} as const;
export type TransferKind = keyof typeof TRANSFER_KIND_LABELS;
export const TRANSFER_KINDS = Object.keys(TRANSFER_KIND_LABELS) as [
  TransferKind,
  ...TransferKind[],
];

export const TRANSFER_STATUS_LABELS = {
  approved: "ينتظر العدّ",
  counted: "عُدّ وينتظر الإرسال",
  sent: "في الطريق",
  received: "وصل",
  cancelled: "ملغى",
} as const;
export type TransferStatus = keyof typeof TRANSFER_STATUS_LABELS;
export const TRANSFER_STATUSES = Object.keys(TRANSFER_STATUS_LABELS) as [
  TransferStatus,
  ...TransferStatus[],
];

/** شاهدان على العدّ والختم، كل واحد يؤكد من حسابه */
export const TRANSFER_WITNESSES = 2;

export const TRANSFER_ACTIONS = [
  "count",
  "pack",
  "witness",
  "send",
  "receive",
  "accept",
  "cancel",
] as const;
export type TransferAction = (typeof TRANSFER_ACTIONS)[number];

/** كيف حُسب المطلوب. يُحفظ مع التوريد كما كان لحظة العدّ */
export const remitSumsSchema = z.object({
  /** ما في صناديق الفرع كلها حسب القيود */
  boxes: z.number().int(),
  /** ما في صندوق المرسل وحده. لا يُطلب منه أكثر منه */
  own: z.number().int(),
  /** ما يبقى في الفرع: رصيد التشغيل، ودفعات التجار القادمة، وحركات تنتظر توضيحاً */
  float: z.number().int(),
  payouts: z.number().int(),
  flagged: z.number().int(),
});
export type RemitSums = z.infer<typeof remitSumsSchema>;
export const requiredOf = ({ boxes, own, float, payouts, flagged }: RemitSums): number =>
  Math.max(0, Math.min(own, boxes - float - payouts - flagged));

export const transferSchema = z.object({
  id,
  kind: z.enum(TRANSFER_KINDS),
  status: z.enum(TRANSFER_STATUSES),
  branchId: id,
  branchName: z.string(),
  createdAt: z.string(),
  approvedByName: z.string().nullable(),
  senderName: z.string().nullable(),
  receiverName: z.string().nullable(),
  carrierName: z.string().nullable(),
  seal: z.string().nullable(),
  sentAt: z.string().nullable(),
  receivedAt: z.string().nullable(),
  /** المبالغ مخفية عمّن سيعدّ حتى يثبّت عدّه */
  required: z.number().int().nullable(),
  sent: z.number().int().nullable(),
  received: z.number().int().nullable(),
  /** مضى على خروجه أكثر من المدة ولم يُستلم */
  isLate: z.boolean(),
  note: z.string().nullable(),
  actions: z.array(z.enum(TRANSFER_ACTIONS)),
});
export type Transfer = z.infer<typeof transferSchema>;

export const personSchema = z.object({ id: z.uuid(), name: z.string() });
export const transferDetailSchema = transferSchema.extend({
  sums: remitSumsSchema.nullable(),
  sendCounts: z.array(cashCountSchema),
  receiveCounts: z.array(cashCountSchema),
  witnesses: z.array(personSchema.extend({ confirmedAt: z.string().nullable() })),
  acceptedByName: z.string().nullable(),
  /** من يُختار منهم عند التجهيز. فارغتان لمن لا يجهّز */
  carriers: z.array(personSchema),
  candidates: z.array(personSchema),
  caseIds: z.array(id),
});
export type TransferDetail = z.infer<typeof transferDetailSchema>;

export const transferCreateBody = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("remit"), branchId: id }),
  z.object({ kind: z.literal("fund"), branchId: id, amount: amount.min(1, "اكتب المبلغ") }),
]);
export const handoverBody = z.object({ receiverId: z.uuid("اختر الزميل"), notes: noteCounts });
export const transferParcelBody = z.object({
  seal: text(40, 3),
  carrierId: z.uuid("اختر من يحمله"),
  witnessIds: z
    .array(z.uuid())
    .length(TRANSFER_WITNESSES, "اختر شاهدين")
    .refine((ids) => new Set(ids).size === ids.length, "اختر شاهدين مختلفين"),
});
export const transferNoteBody = z.object({ note: text(400, 3) });

export const transferListQuery = z.object({
  branchId: idText.optional(),
  kind: z.enum(TRANSFER_KINDS).optional(),
  open: z.stringbool().optional(),
  cursor: idText.optional(),
});
export const transferListSchema = z.object({
  items: z.array(transferSchema),
  nextCursor: z.number().int().nullable(),
});

/** ما على الفرع توريده الآن، أمام من يعتمد. مخفي عمّن يعدّ */
export const remitPlanQuery = z.object({ branchId: idText });
export const remitPlanSchema = z.object({
  sums: remitSumsSchema.omit({ own: true }).nullable(),
  required: z.number().int().nullable(),
  isOverLimit: z.boolean(),
  openTransferId: id.nullable(),
  lastSentAt: z.string().nullable(),
});
export type RemitPlan = z.infer<typeof remitPlanSchema>;
/** الفروع كلها أمام من يتابع توريدها. ما فوق الحد أولاً، ثم الأكبر */
export const remitBranchSchema = z.object({
  branchId: id,
  branchName: z.string(),
  boxes: z.number().int().nullable(),
  /** ما يبقى في الفرع: رصيد التشغيل، ودفعات قادمة، وحركات تنتظر توضيحاً */
  kept: z.number().int(),
  required: z.number().int().nullable(),
  isOverLimit: z.boolean(),
  open: z.object({ id, status: z.enum(TRANSFER_STATUSES) }).nullable(),
  lastSentAt: z.string().nullable(),
});
export type RemitBranch = z.infer<typeof remitBranchSchema>;

/** ما يكتبه من يقبل استلاماً فيه فرق */
export const transferAcceptBody = z.object({ note: optionalText(400) });
