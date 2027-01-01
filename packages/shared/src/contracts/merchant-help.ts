/** المساعدة في تطبيق التاجر: طلباته وردودنا عليها، والتعويض الذي ينتظر جوابه */
import { z } from "zod";
import {
  COMPENSATION_BASIS_CODES,
  COMPENSATION_REASON_CODES,
  type CompensationBasis,
  type CompensationReason,
} from "../compensation.ts";
import { OWN_PROBLEM_KINDS } from "../merchant-help.ts";
import { TICKET_RATING_CODES, TICKET_STATUS_CODES, type TicketStatus } from "../tickets.ts";
import { id, idText, instant, optionalText, text } from "./fields.ts";
import { photoIds, photoSchema } from "./photos.ts";
import { numberParam } from "./shipments.ts";

const sum = z.number().int();

export const ownProblemBody = z
  .object({
    /** يولده التطبيق، فإذا أُرسل مرتين لا يُفتح طلبان */
    requestId: z.uuid(),
    problem: z.enum(OWN_PROBLEM_KINDS, "اختر المشكلة"),
    number: numberParam.shape.number.nullable(),
    payoutId: id.nullable(),
    /** الشكوى على المندوب الذي معه هذه الشحنة. غيره تعرفه الإدارة من الشرح */
    isCourier: z.boolean(),
    text: optionalText(1000),
    photoIds,
  })
  .strict();
export type OwnProblemBody = z.infer<typeof ownProblemBody>;

/** حال الطلب بكلام صاحبه */
export const OWN_TICKET_LABELS: Record<TicketStatus, string> = {
  open: "ننظر فيه",
  waiting: "ننتظر ردك",
  in_case: "فتحنا له قضية",
  solved: "أجبنا عنه",
  closed: "انتهى",
};

export const OWN_TICKET_STEPS = ["answer", "confirm", "reopen"] as const;
export type OwnTicketStep = (typeof OWN_TICKET_STEPS)[number];
/**
 * آخر سطر رآه حين كتب، ويبقى نفسه مع كل إعادة. قوله نفسه بعد هذا السطر هو الأول وصل وضاع جوابه،
 * ولو كتبنا له بعده. ومن رأى كلامه ثم كتبه ثانية يرسل سطراً أحدث. النسخ القديمة لا ترسله
 */
const sawLine = z.number().int().positive().optional();
export const ownTicketStepBody = z.discriminatedUnion("step", [
  z.object({ step: z.literal("answer"), note: text(1000, 1), photoIds, sawLine }).strict(),
  z.object({ step: z.literal("reopen"), note: text(1000, 3), sawLine }).strict(),
  z
    .object({
      step: z.literal("confirm"),
      rating: z.enum(TICKET_RATING_CODES).nullable(),
      note: optionalText(1000),
      sawLine,
    })
    .strict(),
]);
export type OwnTicketStepBody = z.infer<typeof ownTicketStepBody>;

export const ownTicketRowSchema = z.object({
  id,
  /** موضوعه بكلامنا */
  title: z.string(),
  status: z.enum(TICKET_STATUS_CODES),
  number: z.string().nullable(),
  recipientName: z.string().nullable(),
  payoutId: id.nullable(),
  openedAt: instant,
  /** من فريقه. null إذا سجلناه نحن من مكالمته */
  byName: z.string().nullable(),
});
export type OwnTicketRow = z.infer<typeof ownTicketRowSchema>;

/** ما حدث في الطلب مما يخص صاحبه. عملنا الداخلي عليه لا يصل إليه */
export const OWN_TICKET_LINES = {
  opened: "الطلب",
  reply: "ردنا",
  ask: "سؤالنا",
  solve: "جوابنا",
  assistant: "جواب المساعد",
  to_case: "فتحنا قضية لنعرف ما حدث",
  to_follow_up: "وصل الطلب إلى المتابعة",
  case_closed: "انتهت القضية، ونكتب لك النتيجة",
  answer: "رد التاجر",
  confirm: "انتهى الطلب",
  reopen: "فُتح من جديد",
  silent: "أُغلق لأننا لم نستلم رداً",
} as const;
export type OwnTicketLineKind = keyof typeof OWN_TICKET_LINES;
export const OWN_TICKET_LINE_KINDS = Object.keys(OWN_TICKET_LINES) as [
  OwnTicketLineKind,
  ...OwnTicketLineKind[],
];
export const ownTicketLineSchema = z.object({
  id,
  at: instant,
  kind: z.enum(OWN_TICKET_LINE_KINDS),
  /** من فريقه. null لنا */
  byName: z.string().nullable(),
  note: z.string().nullable(),
});
export type OwnTicketLine = z.infer<typeof ownTicketLineSchema>;

export const ownTicketSchema = ownTicketRowSchema.extend({
  /** موعد ردنا، أو موعد النتيجة بعد أول رد. null إذا لم يكن الدور علينا أو فات الموعد */
  replyBy: instant.nullable(),
  /** فات الموعد وهو عندنا */
  isLate: z.boolean(),
  isReplied: z.boolean(),
  rating: z.enum(TICKET_RATING_CODES).nullable(),
  lines: z.array(ownTicketLineSchema),
  photos: z.array(photoSchema),
  steps: z.array(z.enum(OWN_TICKET_STEPS)),
});
export type OwnTicket = z.infer<typeof ownTicketSchema>;
/** isNew false: عندنا طلب مفتوح عن الشيء نفسه، فهو المرجع */
export const ownProblemSentSchema = z.object({ isNew: z.boolean(), ticket: ownTicketSchema });
export type OwnProblemSent = z.infer<typeof ownProblemSentSchema>;

export const ownTicketListQuery = z.object({
  /** طلبات شحنة واحدة */
  number: numberParam.shape.number.optional(),
  cursor: idText.optional(),
});
export const ownTicketListSchema = z.object({
  items: z.array(ownTicketRowSchema),
  nextCursor: id.nullable(),
});
export type OwnTicketList = z.infer<typeof ownTicketListSchema>;

/** ما وصل إليه التعويض عند التاجر */
export const OWN_COMPENSATION_STATES = {
  counting: "نحسب تعويضك",
  answer: "ننتظر ردك",
  objected: "ننظر في اعتراضك",
  paid: "دخل حسابك",
  refused: "لم نوافق",
  found: "وجدنا شحنتك، فاختر",
  returned: "استرجعت شحنتك",
} as const;
export type OwnCompensationState = keyof typeof OWN_COMPENSATION_STATES;
export const OWN_COMPENSATION_STATE_CODES = Object.keys(OWN_COMPENSATION_STATES) as [
  OwnCompensationState,
  ...OwnCompensationState[],
];

/** ما حدث وكيف حُسب، والكلام مع التاجر نفسه */
export const OWN_COMPENSATION_REASONS: Record<CompensationReason, string> = {
  lost: "شحنة ضاعت أو تلفت",
  lost_return: "راجع ضاع أو تلف",
  partial: "تلف أو نقص في شحنة",
  delay: "شحنة تأخرت بسببنا",
  fee: "أجرة أُخذت خطأ",
};
export const OWN_COMPENSATION_BASES: Record<CompensationBasis, string> = {
  collected: "ما كنت ستستلمه من هذه الشحنة",
  declared: "القيمة التي أعلنتها",
  invoice: "فاتورة الشراء",
  market: "سعر السوق، متوسط ثلاثة أسعار",
  agreed: "المبلغ الذي اتفقنا عليه",
  fee: "الأجرة وحدها",
};

export const OWN_COMPENSATION_ANSWERS = ["accept", "object", "take_back", "keep"] as const;
export const ownCompensationAnswerBody = z
  .object({ answer: z.enum(OWN_COMPENSATION_ANSWERS), note: optionalText(1000) })
  .strict();

export const ownCompensationSchema = z.object({
  id,
  state: z.enum(OWN_COMPENSATION_STATE_CODES),
  reason: z.enum(COMPENSATION_REASON_CODES),
  basis: z.enum(COMPENSATION_BASIS_CODES),
  /** ما قررناه. null قبل القرار، ولمن لا يرى الأجرة */
  amount: sum.nullable(),
  /** ما دخل حسابه منه */
  paidAmount: sum.nullable(),
  number: z.string(),
  recipientName: z.string().nullable(),
  /** سبب آخر قرار مكتوباً */
  why: z.string().nullable(),
  decidedAt: instant.nullable(),
  /** بلا جواب يدخل المبلغ حسابه في هذا الوقت، أو يبقى له المال إذا وُجدت شحنته */
  answerBy: instant.nullable(),
  objectBy: instant.nullable(),
  /** من يجيب عنه. null إذا كان هو نفسه منهم */
  waitsForName: z.string().nullable(),
  answers: z.array(z.enum(OWN_COMPENSATION_ANSWERS)),
});
export type OwnCompensation = z.infer<typeof ownCompensationSchema>;
export const ownCompensationListQuery = z.object({ cursor: idText.optional() });
export const ownCompensationListSchema = z.object({
  items: z.array(ownCompensationSchema),
  nextCursor: id.nullable(),
});
export type OwnCompensationList = z.infer<typeof ownCompensationListSchema>;

export const ownHelpSchema = z.object({
  branchName: z.string(),
  branchPhone: z.string().nullable(),
  opensAt: sum,
  closesAt: sum,
  /** ما ينتظر جواب التاجر */
  decisions: z.array(ownCompensationSchema),
});
export type OwnHelp = z.infer<typeof ownHelpSchema>;
