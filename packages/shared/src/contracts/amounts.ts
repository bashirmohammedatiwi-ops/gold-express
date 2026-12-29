/** طلبات تغيير المبلغ عندنا وفي تطبيق التاجر، وقواعد التاجر الثابتة */
import { z } from "zod";
import {
  AMOUNT_KIND_CODES,
  AMOUNT_REASON_CODES,
  AMOUNT_STATUS_CODES,
  AMOUNT_WAY_CODES,
  LEAST_PERCENT,
  MOST_PERCENT,
} from "../amounts.ts";
import { amountProblem } from "../merchant-shipment.ts";
import { REFUNDERS } from "../money.ts";
import { id, optionalText, text, writtenText } from "./fields.ts";
import { phoneCode } from "./merchant-team.ts";

const newAmount = z
  .number()
  .int()
  .min(0)
  .max(100_000_000)
  .superRefine((amount, ctx) => {
    const message = amountProblem(amount);
    if (message) ctx.addIssue({ code: "custom", message });
  });
const requested = {
  /** يولده التطبيق، فإذا أُرسل مرتين لا يُسجل طلبان */
  requestId: z.uuid(),
  amount: newAmount,
};

export const comesBackSchema = z.object({
  kind: z.enum(["partial", "swap"]),
  pieces: z.number().int().min(1).max(99),
  /** بكلام المندوب: «قميص أزرق وحذاء» */
  what: writtenText().min(2, "اكتب ما الذي يرجع").max(200),
});

/** من موظف عندنا، نقلاً عن الزبون. لماذا ينقص المبلغ، أو ما الذي يرجع بدله */
export const amountRequestBody = z
  .object({
    ...requested,
    reason: z.enum(AMOUNT_REASON_CODES).nullable().default(null),
    back: comesBackSchema.strict().nullable().default(null),
    note: optionalText(400),
  })
  .strict()
  .refine(({ reason, back }) => (reason === null) !== (back === null), {
    path: ["reason"],
    message: "اختر السبب، أو اكتب ما الذي يرجع",
  });
export type AmountRequestBody = z.output<typeof amountRequestBody>;
export const amountCodeBody = z.object({ code: phoneCode }).strict();

/** قطعة رجعت بعد التسليم وهي أمام الموظف الآن. الباقي مع الزبون */
export const takeBackBody = z
  .object({
    requestId: z.uuid(),
    ...comesBackSchema.pick({ pieces: true, what: true }).shape,
    /** ما يعود إلى الزبون. صفر لمدفوعة مسبقاً */
    refund: newAmount,
    /** كما رآه الموظف. إذا ثُبّت العدّ قبل أن يحفظ يُرفض، فلا يُعاد المبلغ مرتين */
    by: z.enum(REFUNDERS),
    /** لماذا، ومن وافق عند التاجر */
    note: text(400, 3),
  })
  .strict();
export type TakeBackBody = z.output<typeof takeBackBody>;
export const takeBackOfferSchema = z.object({
  by: z.enum(REFUNDERS),
  courierName: z.string().nullable(),
  isPrepaid: z.boolean(),
  /** لماذا لا تُرجع الآن */
  stopped: z.string().nullable(),
});
export type TakeBackOffer = z.infer<typeof takeBackOfferSchema>;
/** رقم الراجع، ليُطبع ملصقه */
export const takenBackSchema = z.object({ part: z.string() });

export const amountRequestSchema = z.object({
  id,
  /** null مخفي عمّن يعدّ نقد هذه الشحنة، حتى يُعدّ */
  before: z.number().int().nullable(),
  after: z.number().int().nullable(),
  kind: z.enum(AMOUNT_KIND_CODES),
  back: comesBackSchema.nullable(),
  reason: z.enum(AMOUNT_REASON_CODES).nullable(),
  note: z.string().nullable(),
  status: z.enum(AMOUNT_STATUS_CODES),
  askedAt: z.string(),
  askedByName: z.string(),
  /** null لما طلبه التاجر نفسه، فلا أحد ينتظره عند الزبون */
  dueAt: z.string().nullable(),
  way: z.enum(AMOUNT_WAY_CODES).nullable(),
  answeredAt: z.string().nullable(),
  answeredByName: z.string().nullable(),
});
export type AmountRequest = z.infer<typeof amountRequestSchema>;

export const shipmentAmountsSchema = z.object({
  items: z.array(amountRequestSchema),
  /** null لمن لا يطلب. وstopped لماذا لا يُطلب الآن */
  asks: z.object({ current: z.number().int(), stopped: z.string().nullable() }).nullable(),
  /** يستطيع إرسال الرمز وكتابته */
  confirms: z.boolean(),
  /** وافق التاجر وهي مع مندوب، فيعطيه رمز الموافقة إذا انقطع إنترنته */
  givesCode: z.boolean(),
});
export type ShipmentAmounts = z.infer<typeof shipmentAmountsSchema>;

/** يقرؤه الموظف للمندوب، ويفحصه هاتفه بلا إنترنت */
export const approvalCodeSchema = z.object({ code: z.string() });

/** ما ينتظر رد هذا الموظف من فريق التاجر */
export const ownAmountAskSchema = z.object({
  id,
  number: z.string(),
  recipientName: z.string().nullable(),
  description: z.string().nullable(),
  before: z.number().int(),
  after: z.number().int(),
  kind: z.enum(AMOUNT_KIND_CODES),
  /** ما يرجع إليه، بكلام جاهز. null إذا تغير المبلغ وحده */
  back: z.string().nullable(),
  /** null لمن لا يرى الأجرة */
  net: z.number().int().nullable(),
  /** من يسأل ولماذا، بكلام جاهز */
  text: z.string(),
  askedAt: z.string(),
  dueAt: z.string().nullable(),
  /** null إذا كان ضمن حده. وإلا فلماذا يذهب إلى صاحب الحساب */
  overLimit: z.string().nullable(),
  ownerName: z.string(),
});
export type OwnAmountAsk = z.infer<typeof ownAmountAskSchema>;

export const AMOUNT_ANSWERS = ["approve", "refuse", "to_owner"] as const;
export const ownAmountAnswerBody = z.object({ answer: z.enum(AMOUNT_ANSWERS) }).strict();
export type OwnAmountAnswer = (typeof AMOUNT_ANSWERS)[number];

/** يغيّره التاجر بنفسه بعد أن استلمناها */
export const ownAmountBody = z.object(requested).strict();
export type OwnAmountBody = z.output<typeof ownAmountBody>;

/** المبلغ في ملف الشحنة عند التاجر */
export const ownAmountSchema = z.object({
  /** يطلب تغييره من هنا */
  mayAsk: z.boolean(),
  /** آخر ما جرى فيه، بكلام جاهز */
  text: z.string().nullable(),
  tone: z.enum(["plain", "waiting", "bad"]),
  /** ينتظر رده هو */
  ask: ownAmountAskSchema.nullable(),
});
export type OwnAmount = z.infer<typeof ownAmountSchema>;

/** يكتبها صاحب الحساب مرة، فلا تتوقف الشحنة على مكالمة */
export const merchantRulesSchema = z.object({
  /** يفتح الزبون الطرد قبل الدفع. لكل شحنة جديدة */
  allowOpen: z.boolean(),
  /** يأخذ الزبون قسماً ويعيد الباقي */
  allowPartial: z.boolean(),
  /** نوافق عنه على ما لا ينزل عن هذه النسبة. null يسأله دائماً، ولا يراها غيره */
  minPercent: z.number().int().min(LEAST_PERCENT).max(MOST_PERCENT).nullable(),
});
export const merchantRulesBody = merchantRulesSchema.strict();
export type MerchantRules = z.infer<typeof merchantRulesSchema>;
