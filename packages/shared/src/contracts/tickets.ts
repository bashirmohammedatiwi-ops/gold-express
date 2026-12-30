/** تذاكر الدعم: ما طُلب منا، ومن يعمل عليه، وما قيل فيه */
import { z } from "zod";
import { type CaseKind, REPORTABLE_KINDS } from "../problems.ts";
import { DIRECTIONS, STATUSES } from "../shipment.ts";
import {
  TICKET_ASKER_CODES,
  TICKET_CHANNEL_CODES,
  TICKET_OUTCOME_CODES,
  TICKET_PRIORITY_CODES,
  TICKET_RATING_CODES,
  TICKET_STATUS_CODES,
  TICKET_TOPIC_CODES,
} from "../tickets.ts";
import { casePersonSchema } from "./cases.ts";
import { id, idText, optionalText, phoneSchema, text } from "./fields.ts";
import { evidencePhotoSchema } from "./photos.ts";
import { numberParam } from "./shipments.ts";

const why = text(1000, 3);
const topic = z.enum(TICKET_TOPIC_CODES, "اختر الموضوع");
const priority = z.enum(TICKET_PRIORITY_CODES);

/** مكالمة يسجلها موظف. بقية القنوات تصل من تطبيقاتها */
export const ticketBody = z.object({
  expectedUserId: z.uuid().optional(),
  /** يولده التطبيق، فإذا أُرسل مرتين لا تُفتح تذكرتان */
  requestId: z.uuid(),
  asker: z.enum(TICKET_ASKER_CODES),
  topic,
  /** null إذا تُركت للنظام */
  priority: priority.nullable(),
  number: numberParam.shape.number.nullable(),
  /** يلزم إذا لم يُكتب رقم الشحنة، والطالب تاجر */
  merchantId: id.nullable(),
  name: optionalText(100),
  phone: phoneSchema.nullable(),
  /** من عليه الشكوى. null إذا لم يُعرف */
  aboutId: z.uuid().nullable(),
  text: why,
});
export type TicketBody = z.infer<typeof ticketBody>;
export const ticketOpenedSchema = z.object({
  id,
  priority,
  /** يُقال لصاحبها */
  respondBy: z.string(),
  reviewStatus: z.boolean().optional(),
});
export type TicketOpened = z.infer<typeof ticketOpenedSchema>;

export const TICKET_STEPS = {
  solve: "أجب عنها",
  reply: "رد مؤقت",
  ask: "اسأل صاحبها",
  to_case: "افتح قضية",
  to_follow_up: "حوّلها للمتابعة",
  answer: "وصل رده",
  confirm: "أكد صاحبها الحل",
  take: "أنا أعمل عليها",
  assign: "أعطها لغيرك",
  retopic: "صحح الموضوع",
  raise: "ارفع الأولوية",
  note: "ملاحظة داخلية",
  reopen: "افتحها من جديد",
  review: "نظرت في التقييم",
} as const;
export type TicketStep = keyof typeof TICKET_STEPS;
export const TICKET_STEP_CODES = Object.keys(TICKET_STEPS) as [TicketStep, ...TicketStep[]];

/** ما كان أمام الموظف حين بدأ العمل. الهوية الفعلية من جلسة الخادم وحدها. */
export const ticketExpectations = z.object({
  expectedUserId: z.uuid().optional(),
  expectedIsMine: z.boolean().optional(),
});
export type TicketExpectations = z.infer<typeof ticketExpectations>;
// الخطوات المباشرة والحكم على اقتراح المساعد يعتمدان على آخر حدث شاهده الموظف.
export const ticketStepExpectations = ticketExpectations.extend({ expectedEventId: id.optional() });
export type TicketStepExpectations = z.infer<typeof ticketStepExpectations>;
const withNote = <S extends TicketStep>(step: S) =>
  ticketStepExpectations.extend({ step: z.literal(step), note: why });
export const ticketStepBody = z.discriminatedUnion("step", [
  withNote("solve"),
  withNote("reply"),
  withNote("ask"),
  withNote("answer"),
  withNote("note"),
  withNote("reopen"),
  withNote("review"),
  withNote("to_follow_up"),
  ticketStepExpectations.extend({ step: z.literal("take") }),
  ticketStepExpectations.extend({
    step: z.literal("assign"),
    ownerId: z.uuid("اختر موظفاً"),
    note: why,
  }),
  ticketStepExpectations.extend({ step: z.literal("retopic"), topic }),
  ticketStepExpectations.extend({ step: z.literal("raise"), priority, note: why }),
  ticketStepExpectations.extend({
    step: z.literal("to_case"),
    kind: z.enum(REPORTABLE_KINDS as [CaseKind, ...CaseKind[]], "اختر نوع القضية"),
    /** من تخصه الشكوى أو الخطر */
    courierId: z.uuid().nullable(),
    note: why,
  }),
  ticketStepExpectations.extend({
    step: z.literal("confirm"),
    /** null إذا لم يُسأل أو لم يجب */
    rating: z.enum(TICKET_RATING_CODES).nullable(),
    note: optionalText(1000),
  }),
]);
export type TicketStepBody = z.infer<typeof ticketStepBody>;

export const TICKET_EVENTS = {
  ...TICKET_STEPS,
  opened: "طلب",
  solve: "الجواب",
  ask: "سؤال لصاحبها",
  answer: "رد صاحبها",
  outsider: "كُتب من هاتف آخر",
  take: "يعمل عليها",
  assign: "أُعطيت لغيره",
  escalated: "تجاوزت مهلتها فانتقلت",
  assigned: "صاحب العمل الآن",
  case_closed: "أُغلقت القضية",
  assistant: "جواب المساعد",
  silent: "أُغلقت بلا رد من صاحبها",
} as const;
export type TicketEventKind = keyof typeof TICKET_EVENTS;
export const TICKET_EVENT_CODES = Object.keys(TICKET_EVENTS) as [
  TicketEventKind,
  ...TicketEventKind[],
];

export const ticketSchema = z.object({
  id,
  topic,
  priority,
  status: z.enum(TICKET_STATUS_CODES),
  channel: z.enum(TICKET_CHANNEL_CODES),
  asker: z.enum(TICKET_ASKER_CODES),
  askerName: z.string(),
  /** null للإدارة العامة */
  branchName: z.string().nullable(),
  number: z.string().nullable(),
  text: z.string(),
  ownerName: z.string().nullable(),
  isMine: z.boolean(),
  /** null إذا كان الدور على غيرنا أو أُغلقت */
  dueAt: z.string().nullable(),
  openedAt: z.string(),
  closedAt: z.string().nullable(),
  caseId: id.nullable(),
  rating: z.enum(TICKET_RATING_CODES).nullable(),
});
export type Ticket = z.infer<typeof ticketSchema>;

export const ticketEventSchema = z.object({
  id,
  at: z.string(),
  kind: z.enum(TICKET_EVENT_CODES),
  /** null للنظام نفسه */
  actorName: z.string().nullable(),
  note: z.string().nullable(),
});
export type TicketEvent = z.infer<typeof ticketEventSchema>;

export const ticketDetailSchema = ticketSchema.extend({
  merchantName: z.string().nullable(),
  /** من عليه الشكوى */
  about: casePersonSchema.nullable(),
  openedByName: z.string().nullable(),
  /** القضية قد تكون في فرع آخر، فيعرف رقمها ولا يفتحها */
  opensCase: z.boolean(),
  /** الكشف الذي يسأل عنه التاجر */
  payoutId: id.nullable(),
  outcome: z.enum(TICKET_OUTCOME_CODES).nullable(),
  /** مخفي. يُكشف لمن يتصل ويُسجل */
  phone: z.string(),
  shipment: z
    .object({
      number: z.string(),
      status: z.enum(STATUSES),
      direction: z.enum(DIRECTIONS),
      currentBranchName: z.string(),
      nextBranchName: z.string().nullable(),
      courierName: z.string().nullable(),
      postponedTo: z.string().nullable(),
      changedAt: z.string(),
    })
    .nullable(),
  events: z.array(ticketEventSchema),
  photos: z.array(evidencePhotoSchema),
  /** ما يستطيع هذا المستخدم أن يفعله الآن */
  steps: z.array(z.enum(TICKET_STEP_CODES)),
});
export type TicketDetail = z.infer<typeof ticketDetailSchema>;

export const nextTicketSchema = z.object({
  ticket: ticketDetailSchema.nullable(),
  /** ما عنده الآن، ومعه هذه */
  mine: z.number().int(),
  doneToday: z.number().int(),
});
export type NextTicket = z.infer<typeof nextTicketSchema>;
export const ticketPhoneSchema = z.object({ phone: z.string() });

export const TICKET_VIEWS = {
  mine: "عندي",
  open: "تنتظرنا",
  waiting: "تنتظر صاحبها",
  in_case: "قضاياها مفتوحة",
  bad: "تقييم سيئ",
  closed: "أُغلقت",
} as const;
export type TicketView = keyof typeof TICKET_VIEWS;
export const TICKET_VIEW_CODES = Object.keys(TICKET_VIEWS) as [TicketView, ...TicketView[]];

export const ticketListQuery = z.object({
  view: z.enum(TICKET_VIEW_CODES).default("open"),
  branchId: idText.optional(),
  topic: topic.optional(),
  late: z.stringbool().optional(),
  number: numberParam.shape.number.optional(),
  cursor: z.string().max(60).optional(),
});
export const ticketListSchema = z.object({
  items: z.array(ticketSchema),
  nextCursor: z.string().nullable(),
});
export const ticketCountsSchema = z.object({
  views: z.record(z.enum(TICKET_VIEW_CODES), z.number().int()),
  late: z.number().int(),
  /** تقييم آخر 30 يوماً */
  rated: z.object({ good: z.number().int(), bad: z.number().int() }),
});
export type TicketCounts = z.infer<typeof ticketCountsSchema>;

export const urgentWordsSchema = z.object({ words: z.array(text(30, 3)).max(100) });
