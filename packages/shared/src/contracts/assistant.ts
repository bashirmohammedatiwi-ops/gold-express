/** محادثة المساعد في تطبيق التاجر، وما يقترحه في التذكرة، وإعداداته */
import { z } from "zod";
import {
  ASSISTANT_SCREEN_CODES,
  type AssistantScreen,
  READING_VERDICT_CODES,
} from "../assistant.ts";
import { ASKED_KINDS, type AskedKind, CHANGE_WAYS } from "../changes.ts";
import { OWN_TONES } from "../merchant-shipment.ts";
import { TICKET_PRIORITY_CODES, TICKET_TOPIC_CODES } from "../tickets.ts";
import { id, instant, optionalText, text } from "./fields.ts";
import { ownerProof } from "./merchant-team.ts";
import { ticketStepExpectations } from "./tickets.ts";

const askedKind = z.enum(ASKED_KINDS as [AskedKind, ...AskedKind[]]);

export const ASSISTANT_CHANGE_STATES = ["proposed", "sent", "dropped"] as const;
/** بطاقة التغيير. السيرفر يملأ كل قيمة فيها من الشحنة نفسها */
export const assistantChangeSchema = z.object({
  id: z.uuid(),
  number: z.string(),
  recipientName: z.string().nullable(),
  areaName: z.string().nullable(),
  kind: askedKind,
  before: z.string().nullable(),
  /** null للإيقاف */
  after: z.string().nullable(),
  way: z.enum(CHANGE_WAYS),
  why: z.string().nullable(),
  state: z.enum(ASSISTANT_CHANGE_STATES),
  /** أين وصل بعد إرساله، بكلام جاهز */
  outcome: z.string().nullable(),
  /** أُرسل ولم ينتهِ، فلا يُعرض كأنه تم */
  isPending: z.boolean(),
});
export type AssistantChange = z.infer<typeof assistantChangeSchema>;

export const assistantParcelSchema = z.object({
  number: z.string(),
  recipientName: z.string().nullable(),
  areaName: z.string().nullable(),
  title: z.string(),
  tone: z.enum(OWN_TONES),
  postponedTo: z.string().nullable(),
});
export const assistantDoorSchema = z.object({
  screen: z.enum(ASSISTANT_SCREEN_CODES as [AssistantScreen, ...AssistantScreen[]]),
  number: z.string().nullable(),
});
/** ما يظهر تحت كلام المساعد من بيانات النظام */
export const assistantFactSchema = z.object({
  shipment: assistantParcelSchema.nullable(),
  /** شاشة يكمل فيها بنفسه */
  opens: assistantDoorSchema.nullable(),
  /** طلب وصل موظفاً */
  ticketId: id.nullable(),
});
export type AssistantFact = z.infer<typeof assistantFactSchema>;

export const assistantMessageSchema = z.object({
  id,
  at: instant,
  isMine: z.boolean(),
  text: z.string(),
  facts: z.array(assistantFactSchema),
  changes: z.array(assistantChangeSchema),
});

export const assistantChatSchema = z.object({
  /** false: أُطفئ، أو وصل حده، أو نفدت رسائل اليوم. يفتح النموذج العادي */
  isReady: z.boolean(),
  messages: z.array(assistantMessageSchema),
});
export type AssistantChat = z.infer<typeof assistantChatSchema>;

export const assistantMessageBody = z
  .object({
    /** يولده التطبيق، فإذا أُرسلت مرتين لا يُجاب مرتين */
    requestId: z.uuid(),
    text: text(1000),
    /** الشحنة التي فتح المساعد من ملفها */
    number: z.string().max(20).nullable(),
  })
  .strict();
export type AssistantMessageBody = z.infer<typeof assistantMessageBody>;

export const assistantConfirmBody = z
  .object({ code: ownerProof.optional(), toStaff: z.boolean().default(false) })
  .strict();
export type AssistantConfirmBody = z.output<typeof assistantConfirmBody>;

/** قراءة المساعد لتذكرة، يراها الموظف بجانب نصها الأصلي */
export const ticketReadingSchema = z.object({
  summary: z.string(),
  nextStep: z.string().nullable(),
  topic: z.enum(TICKET_TOPIC_CODES),
  priority: z.enum(TICKET_PRIORITY_CODES),
  /** null إذا لم يقترح رداً، كما في المال والشكوى */
  reply: z.string().nullable(),
  /** تغيير جهزه وينتظر تأكيد صاحبه من تطبيقه */
  change: assistantChangeSchema.nullable(),
  verdict: z.enum(READING_VERDICT_CODES).nullable(),
  mayJudge: z.boolean(),
});
export type TicketReading = z.infer<typeof ticketReadingSchema>;
/** البطاقة التي جهزها المساعد في طلب التاجر، يؤكدها من تطبيقه */
export const ownTicketCardSchema = z.object({ change: assistantChangeSchema.nullable() });
export const ticketReadingResponse = z.object({ reading: ticketReadingSchema.nullable() });
export const readingVerdictBody = z.discriminatedUnion("verdict", [
  ticketStepExpectations.extend({ verdict: z.literal("send"), text: text(1000, 3) }).strict(),
  ticketStepExpectations.extend({ verdict: z.literal("reject"), note: optionalText(400) }).strict(),
]);
export type ReadingVerdictBody = z.infer<typeof readingVerdictBody>;

export const assistantSettingsBody = z
  .object({
    capUsd: z.number().int().min(0).max(10_000),
    /** ما لا يجهزه المساعد، ويفتح له نموذجه */
    stoppedKinds: z.array(askedKind),
    /** ما يرد عليه في التذاكر بلا موظف */
    automaticTopics: z.array(z.enum(TICKET_TOPIC_CODES)),
  })
  .strict();
export type AssistantSettingsBody = z.infer<typeof assistantSettingsBody>;
export const assistantSettingsSchema = assistantSettingsBody.extend({
  /** عند السيرفر ما يعمل به */
  isConnected: z.boolean(),
  /** نموذج تدريب يرد بقواعد ثابتة، بلا ذكاء وبلا كلفة */
  isRehearsal: z.boolean(),
  month: z.object({
    spentUsd: z.number(),
    chats: z.number().int(),
    tickets: z.number().int(),
    /** بلغت 80% من الحد */
    isNearCap: z.boolean(),
  }),
  topics: z.array(
    z.object({
      topic: z.enum(TICKET_TOPIC_CODES),
      agreed: z.number().int(),
      total: z.number().int(),
      mayAutomate: z.boolean(),
    }),
  ),
});
export type AssistantSettings = z.infer<typeof assistantSettingsSchema>;

/** عينة الأسبوع: ما قيل، وهل كان صحيحاً */
export const assistantReviewSchema = z.object({
  id,
  kind: z.enum(["chat", "ticket"]),
  at: instant,
  merchantName: z.string().nullable(),
  lines: z.array(z.object({ isAssistant: z.boolean(), text: z.string() })),
});
export type AssistantReview = z.infer<typeof assistantReviewSchema>;
export const assistantReviewsSchema = z.object({
  items: z.array(assistantReviewSchema),
  reviewed: z.number().int(),
  wrong: z.number().int(),
});
export type AssistantReviews = z.infer<typeof assistantReviewsSchema>;
export const assistantReviewBody = z
  .object({
    kind: z.enum(["chat", "ticket"]),
    id,
    isRight: z.boolean(),
    note: optionalText(500),
  })
  .strict();
