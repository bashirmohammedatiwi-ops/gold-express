/** طلبات التغيير في الشحنات، وجواب من بيده الشحنة */
import { z } from "zod";
import {
  ASKED_KINDS,
  CHANGE_KINDS,
  CHANGE_PLACE_CODES,
  CHANGE_STATUS_CODES,
  CHANGE_TROUBLE_CODES,
} from "../changes.ts";
import { TICKET_ASKER_CODES } from "../tickets.ts";
import { id, idText, optionalText, phoneSchema, text } from "./fields.ts";

const asked = z.object({
  /** يولده التطبيق، فإذا أُرسل مرتين لا يُسجل تغييران */
  requestId: z.uuid(),
  asker: z.enum(TICKET_ASKER_CODES),
  /** إلزامي إذا كان القرار لموظف، وعند الإلغاء */
  reason: optionalText(400),
});
export const changeBody = z.discriminatedUnion("kind", [
  asked.extend({ kind: z.literal("date"), value: z.iso.date("اختر الموعد") }),
  asked.extend({ kind: z.literal("address"), value: text(300, 3) }),
  asked.extend({ kind: z.literal("phone"), value: phoneSchema }),
  asked.extend({ kind: z.literal("phone2"), value: phoneSchema }),
  asked.extend({ kind: z.literal("note"), value: text(500) }),
  asked.extend({ kind: z.literal("cancel"), value: z.null() }),
]);
export type ChangeBody = z.infer<typeof changeBody>;

export const changeAnswerBody = z
  .object({
    /** null إذا شاهده ويعمل به */
    trouble: z.enum(CHANGE_TROUBLE_CODES).nullable(),
    /** إلزامي لمن يجيب عن غيره بعد مكالمة */
    note: optionalText(400),
  })
  .strict();
export type ChangeAnswerBody = z.infer<typeof changeAnswerBody>;

/** قرار المتابعة فيما طلبه التاجر من تطبيقه */
export const changeDecisionBody = z
  .object({
    accept: z.boolean(),
    /** ما تأكد منه، أو لماذا لا يُقبل. الثاني يقرؤه التاجر */
    note: text(400),
  })
  .strict();
export type ChangeDecisionBody = z.infer<typeof changeDecisionBody>;

export const shipmentChangeSchema = z.object({
  id,
  number: z.string(),
  kind: z.enum(CHANGE_KINDS),
  asker: z.enum(TICKET_ASKER_CODES),
  before: z.string().nullable(),
  /** null للإلغاء */
  after: z.string().nullable(),
  reason: z.string().nullable(),
  status: z.enum(CHANGE_STATUS_CODES),
  askedAt: z.string(),
  askedByName: z.string(),
  /** جهزه المساعد الذكي وأكده صاحبه */
  isByAssistant: z.boolean(),
  merchantName: z.string(),
  recipientName: z.string().nullable(),
  branchName: z.string(),
  /** أين هي الآن، ومع من */
  place: z.enum(CHANGE_PLACE_CODES),
  holderName: z.string().nullable(),
  /** null حتى يبدأ المندوب يومه، أو تصل من الطريق */
  dueAt: z.string().nullable(),
  isLate: z.boolean(),
  answeredAt: z.string().nullable(),
  answeredByName: z.string().nullable(),
  trouble: z.enum(CHANGE_TROUBLE_CODES).nullable(),
  answerNote: z.string().nullable(),
  decidedByName: z.string().nullable(),
  decisionNote: z.string().nullable(),
  mayDecide: z.boolean(),
  /** self بيده الشحنة، وcall يجيب عنه بعد مكالمة ويكتب ما قاله */
  mayAnswer: z.enum(["self", "call"]).nullable(),
});
export type ShipmentChange = z.infer<typeof shipmentChangeSchema>;

export const changeOptionSchema = z.object({
  kind: z.enum(ASKED_KINDS),
  allow: z.enum(["direct", "decision", "no"]),
  why: z.string().nullable(),
  current: z.string().nullable(),
});
export type ChangeOption = z.infer<typeof changeOptionSchema>;

export const shipmentChangesSchema = z.object({
  /** الأحدث أولاً */
  items: z.array(shipmentChangeSchema),
  /** ما يستطيع هذا المستخدم طلبه. فارغة لمن لا يستطيع */
  options: z.array(changeOptionSchema),
  /** حدود الموعد. until يكون null إذا انتهت أيام التأجيل */
  dates: z.object({ from: z.string(), until: z.string().nullable() }),
});
export type ShipmentChanges = z.infer<typeof shipmentChangesSchema>;

export const CHANGE_VIEWS = {
  waiting: "تنتظر التأكيد",
  asked: "تنتظر قراراً",
  stuck: "تعذرت",
  all: "كلها",
} as const;
export type ChangeView = keyof typeof CHANGE_VIEWS;
export const changeListQuery = z.object({
  view: z.enum(Object.keys(CHANGE_VIEWS) as [ChangeView, ...ChangeView[]]).default("waiting"),
  branchId: idText.optional(),
  cursor: idText.optional(),
});
export const changeListSchema = z.object({
  items: z.array(shipmentChangeSchema),
  nextCursor: id.nullable(),
});
export type ChangeList = z.infer<typeof changeListSchema>;
