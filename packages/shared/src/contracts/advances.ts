/** السلفة: طلبها، والموافقة عليها، وصرفها، وتسديدها، وشطب ما لا يُسترد منها */
import { z } from "zod";
import {
  ADVANCE_ACTION_CODES,
  ADVANCE_CONDITION_CODES,
  ADVANCE_FULL_REASON_CODES,
  ADVANCE_STATUS_CODES,
  type AdvanceStatus,
} from "../advances.ts";
import { amount, id, idText, optionalText, text } from "./fields.ts";

const money = amount.min(250, "أقل مبلغ 250 د.ع");
const why = text(400, 3);

/** يكتبه مدير الفرع مع رأيه */
export const advanceRequestBody = z.object({
  amount: amount.min(1000, "أقل سلفة 1,000 د.ع"),
  note: why,
});
export const advanceStepBody = z.discriminatedUnion("step", [
  z.object({ step: z.literal("approve"), amount: money, note: optionalText(400) }),
  z.object({ step: z.literal("reject"), note: why }),
  /** amount ما كان على الشاشة. إذا نقص السقف يُرفض، ويوقّع التاجر على المبلغ الجديد */
  z.object({
    step: z.literal("pay"),
    amount: money,
    paper: text(100),
    receiverName: text(100, 3),
  }),
  /** remaining ما كان على الشاشة، فلا يُسجل تسديد مرتين */
  z.object({ step: z.literal("repay"), amount: money, remaining: amount }),
  z.object({ step: z.literal("repay_ready"), amount: money, remaining: amount }),
  z.object({ step: z.literal("write_off"), remaining: amount, note: why }),
]);
export type AdvanceStepBody = z.infer<typeof advanceStepBody>;

export const ADVANCE_EVENTS = {
  requested: "طُلبت",
  approve: "وافقت الإدارة",
  reject: "رُفضت",
  pay: "استلمها التاجر",
  from_shipments: "تسديد من شحنات وصل مالها",
  repay: "تسديد نقداً",
  repay_ready: "تسديد من ماله الجاهز",
  full: "صار يُخصم كل ما يصير جاهزاً",
  case_opened: "فُتحت قضية دين",
  lapsed: "لم تُصرف في موعدها",
  write_off: "شُطب الباقي",
} as const;
export type AdvanceEventKind = keyof typeof ADVANCE_EVENTS;
export const ADVANCE_EVENT_CODES = Object.keys(ADVANCE_EVENTS) as [
  AdvanceEventKind,
  ...AdvanceEventKind[],
];

export const advanceSchema = z.object({
  id,
  merchantId: id,
  merchantName: z.string(),
  branchName: z.string(),
  status: z.enum(ADVANCE_STATUS_CODES),
  /** المطلوب، ثم ما وافقت عليه الإدارة، ثم ما صُرف */
  amount: z.number().int(),
  repaid: z.number().int(),
  writtenOff: z.number().int(),
  remaining: z.number().int(),
  requestedByName: z.string(),
  requestedAt: z.string(),
  requestNote: z.string(),
  decidedByName: z.string().nullable(),
  decisionNote: z.string().nullable(),
  /** تُصرف قبله أو تُلغى الموافقة */
  payBy: z.string().nullable(),
  paidAt: z.string().nullable(),
  paidByName: z.string().nullable(),
  receiverName: z.string().nullable(),
  /** السند الذي وقّعه التاجر على المبلغ ونسبة التسديد وأن الباقي دين عليه */
  paper: z.string().nullable(),
  /** بعده يُخصم كل ما يصير جاهزاً */
  fullFrom: z.string().nullable(),
  fullReason: z.enum(ADVANCE_FULL_REASON_CODES).nullable(),
  caseId: id.nullable(),
  /** ما يستطيع هذا المستخدم أن يفعله الآن */
  actions: z.array(z.enum(ADVANCE_ACTION_CODES)),
});
export type Advance = z.infer<typeof advanceSchema>;

export const advanceDetailSchema = advanceSchema.extend({
  /** ما يُصرف الآن: الأقل من الموافق عليه والسقف. null إذا لم تنتظر الصرف */
  payable: z.number().int().nullable(),
  events: z.array(
    z.object({
      id,
      at: z.string(),
      kind: z.enum(ADVANCE_EVENT_CODES),
      /** null للنظام نفسه */
      actorName: z.string().nullable(),
      amount: z.number().int().nullable(),
      note: z.string().nullable(),
    }),
  ),
});
export type AdvanceDetail = z.infer<typeof advanceDetailSchema>;

/** السقف الآن وكيف حُسب. null لمن يعدّ نقد المندوبين، لأن فيه نقداً لم يُعدّ */
export const advanceQuoteSchema = z.object({
  proven: z.number().int(),
  unproven: z.number().int(),
  inTransit: z.number().int(),
  fees: z.number().int(),
  owes: z.number().int(),
  returnRate: z.number(),
  transitShare: z.number(),
  ceiling: z.number().int(),
});
export type AdvanceQuote = z.infer<typeof advanceQuoteSchema>;

export const merchantAdvanceSchema = z.object({
  /** مغلقة حتى تحدد الإدارة حد الشركة */
  isOpen: z.boolean(),
  /** أعلى سلفة لهذا التاجر. null إذا لم تُفتح له */
  ceiling: z.number().int().nullable(),
  current: advanceSchema.nullable(),
  quote: advanceQuoteSchema.nullable(),
  conditions: z.array(
    z.object({
      code: z.enum(ADVANCE_CONDITION_CODES),
      value: z.number(),
      limit: z.number(),
      isMet: z.boolean(),
    }),
  ),
  canRequest: z.boolean(),
  canSetTerms: z.boolean(),
});
export type MerchantAdvance = z.infer<typeof merchantAdvanceSchema>;

/** null يغلقها لهذا التاجر. ما صُرف له يبقى حتى يسدده */
export const advanceTermsBody = z.object({ ceiling: money.nullable(), note: why });

export const ADVANCE_VIEWS = {
  requested: { label: "تنتظر الموافقة", statuses: ["requested"] },
  approved: { label: "جاهزة للصرف", statuses: ["approved"] },
  open: { label: "يسددونها", statuses: ["open"] },
  done: { label: "انتهت", statuses: ["repaid", "written_off", "rejected", "lapsed"] },
} as const satisfies Record<string, { label: string; statuses: readonly AdvanceStatus[] }>;
export type AdvanceView = keyof typeof ADVANCE_VIEWS;
export const ADVANCE_VIEW_CODES = Object.keys(ADVANCE_VIEWS) as [AdvanceView, ...AdvanceView[]];
export const advanceListQuery = z.object({
  view: z.enum(ADVANCE_VIEW_CODES),
  branchId: idText.optional(),
  cursor: idText.optional(),
});
export const advanceListSchema = z.object({
  items: z.array(advanceSchema),
  nextCursor: z.number().int().nullable(),
});
