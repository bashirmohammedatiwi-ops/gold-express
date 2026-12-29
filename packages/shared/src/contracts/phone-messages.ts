/** رسائل الهاتف: نصوصها، وسجل ما خرج منها، ومن أوقفها. وإعلان الإدارة للتجار */
import { z } from "zod";
import {
  ANNOUNCEMENT_STATUS_CODES,
  AUDIENCE_CODES,
  MESSAGE_MOMENTS,
  MESSAGE_REASON_CODES,
  MESSAGE_STATUS_CODES,
  STOPPER_CODES,
} from "../phone-messages.ts";
import { id, idText, instant, phoneSchema, searchText, text } from "./fields.ts";

const count = z.number().int();

/** هل تخرج رسائل، وماذا ينقصها، وكم خرج منها. يظهر فوق كل صفحة عنها */
export const messagesStateSchema = z.object({
  /** القسم يعمل في مكان من نطاق السائل */
  isOn: z.boolean(),
  /** اختيرت شركة ترسل */
  hasProvider: z.boolean(),
  /** ثمن الجزء الواحد بالدينار. null لم يُكتب بعد */
  price: count.nullable(),
  /** ساعات الإرسال */
  from: count,
  until: count,
  waiting: count,
  /** فشلت خلال اليوم، فما زال في إعادتها نفع */
  mayRetry: count,
  /** ما خرج منذ أول الشهر */
  month: z.object({ sent: count, parts: count }),
});
export type MessagesState = z.infer<typeof messagesStateSchema>;

const moment = z.enum(MESSAGE_MOMENTS);
export const messageTemplateSchema = z.object({
  moment,
  text: z.string(),
  isOn: z.boolean(),
  /** كم شحنة وصلت هذه الحال في 30 يوماً، وبه تُقدَّر كلفتها. null لا نعدّها */
  monthly: count.nullable(),
  updatedByName: z.string().nullable(),
  updatedAt: instant.nullable(),
});
export type MessageTemplate = z.infer<typeof messageTemplateSchema>;
export const messageTemplatesSchema = z.array(messageTemplateSchema);
export const messageTemplateParam = z.object({ moment });
export const messageTemplateBody = z.object({ text: text(300), isOn: z.boolean() }).strict();

export const phoneMessageSchema = z.object({
  id,
  /** null لإعلان */
  moment: moment.nullable(),
  /** رقم الشحنة، أو اسم التاجر */
  shipmentNumber: z.string().nullable(),
  merchantName: z.string().nullable(),
  branchName: z.string(),
  /** مخفي وسطه */
  phone: z.string(),
  text: z.string(),
  parts: count,
  status: z.enum(MESSAGE_STATUS_CODES),
  reason: z.enum(MESSAGE_REASON_CODES).nullable(),
  createdAt: instant,
  /** متى تُرسل، إن كانت تنتظر */
  nextAt: instant.nullable(),
  sentAt: instant.nullable(),
  mayRetry: z.boolean(),
});
export type PhoneMessage = z.infer<typeof phoneMessageSchema>;
export const phoneMessageListQuery = z.object({
  status: z.enum(MESSAGE_STATUS_CODES).optional(),
  /** هاتف كامل، أو رقم شحنة */
  q: searchText,
  announcementId: idText.optional(),
  cursor: idText.optional(),
});
export type PhoneMessageListQuery = z.output<typeof phoneMessageListQuery>;
export const phoneMessageListSchema = z.object({
  items: z.array(phoneMessageSchema),
  nextCursor: count.nullable(),
});
/** رسالة واحدة، أو كل ما فشل خلال اليوم */
export const messageRetryBody = z.object({ id: id.nullable() }).strict();
export const retriedSchema = z.object({ count });

export const messageStopSchema = z.object({
  phone: z.string(),
  by: z.enum(STOPPER_CODES),
  /** الموظف الذي أوقفها بطلبه */
  byName: z.string().nullable(),
  at: instant,
});
export type MessageStop = z.infer<typeof messageStopSchema>;
export const messageStopsQuery = z.object({ phone: phoneSchema.optional() });
/** لرقم مكتوب: هو وحده إن كان موقوفاً. وبلا رقم: آخر ما أُوقف */
export const messageStopsSchema = z.object({ items: z.array(messageStopSchema), total: count });
export const messageStopBody = z.object({ phone: phoneSchema, stop: z.boolean() }).strict();
/** من صاحب الحساب، عن رقمه هو */
export const ownMessagesBody = z.object({ stop: z.boolean() }).strict();
/** null: رسائل الهاتف مطفأة، فلا يُسأل عنها */
export const ownMessagesSchema = z.object({ isStopped: z.boolean().nullable() });
export type OwnMessages = z.infer<typeof ownMessagesSchema>;

/** لمن: كل الشركة أو إقليم أو فرع، ومن منهم. أو تجار بأسمائهم */
const audienceFields = z.object({
  regionId: id.nullable(),
  branchId: id.nullable(),
  audience: z.enum(AUDIENCE_CODES),
  merchantIds: z.array(id).max(200, "أكثر ما يُختار بالاسم 200 تاجر"),
  byPhone: z.boolean(),
});
export const audienceBody = audienceFields.strict();
export type AudienceBody = z.output<typeof audienceBody>;
export const audienceSchema = z.object({
  merchants: count,
  /** أصحاب الحسابات ومدراء متاجرهم الذين دخلوا التطبيق */
  people: count,
  /** هواتف أصحاب الحسابات التي لم توقف رسائلنا. صفر إذا لم تُطلب الرسائل */
  phones: count,
});
export type AudienceCount = z.infer<typeof audienceSchema>;

export const announcementBody = audienceFields
  .extend({ title: text(80, 3), text: text(500, 3) })
  .strict();
export type AnnouncementBody = z.output<typeof announcementBody>;
export const announcementSchema = z.object({
  id,
  title: z.string(),
  text: z.string(),
  audience: z.enum(AUDIENCE_CODES),
  /** اسم الفرع أو الإقليم. null الشركة كلها */
  placeName: z.string().nullable(),
  /** أسماء من اختيروا، إن اختيروا بأسمائهم */
  merchantNames: z.array(z.string()),
  byPhone: z.boolean(),
  status: z.enum(ANNOUNCEMENT_STATUS_CODES),
  preparedByName: z.string(),
  preparedAt: instant,
  decidedByName: z.string().nullable(),
  decidedAt: instant.nullable(),
  note: z.string().nullable(),
  /** أعدّه القارئ نفسه، فيسحبه ولا يوافق عليه */
  isMine: z.boolean(),
  /** قبل الموافقة: من سيصلهم الآن. وبعدها: من وصلهم. null لما لم يُرسل */
  reach: audienceSchema.nullable(),
  /** كم منهم فتحه. null قبل إرساله، وبعد أن تُحذف التنبيهات */
  read: count.nullable(),
  /** رسائل الهاتف: كم خرج منها وكم فشل. null بلا رسائل، وبعد أن يُحذف السجل */
  sms: z.object({ sent: count, failed: count }).nullable(),
});
export type Announcement = z.infer<typeof announcementSchema>;
export const announcementListQuery = z.object({ cursor: idText.optional() });
export const announcementListSchema = z.object({
  items: z.array(announcementSchema),
  nextCursor: count.nullable(),
});
/** ما ينتظر شخصاً ثانياً، لصفحة البداية */
export const waitingAnnouncementsSchema = z.array(
  z.object({ id, title: z.string(), isMine: z.boolean() }),
);
export type WaitingAnnouncement = z.infer<typeof waitingAnnouncementsSchema>[number];
