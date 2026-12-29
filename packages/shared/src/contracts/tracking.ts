/** صفحة الزبون: ما يراه من شحنته، وما يطلبه منها */
import { z } from "zod";
import { toLatinDigits } from "../phone.ts";
import { TICKET_RATING_CODES } from "../tickets.ts";
import { CUSTOMER_PROBLEM_KINDS } from "../tracking.ts";
import { id, instant, optionalText, text } from "./fields.ts";
import { OWN_TICKET_LINE_KINDS, OWN_TICKET_STEPS } from "./merchant-help.ts";

/** ما في آخر الرابط */
export const trackParam = z.object({ token: z.string().regex(/^[\w-]{12,40}$/) });

/** أرقام البلاغات التي كتبها هذا الهاتف. من يحملها يقرأ ما في البلاغ ويرد عليه */
const reportKeys = z.array(z.uuid()).max(20);
export const trackQuery = z.object({
  keys: z
    .string()
    .default("")
    .transform((list) => list.split(",").filter(Boolean))
    .pipe(reportKeys),
});

export const trackReportSchema = z.object({
  id,
  title: z.string(),
  status: z.string(),
  isOver: z.boolean(),
  openedAt: instant,
  /** متى نرد. null إذا لم يكن الدور علينا أو فات الموعد */
  replyBy: instant.nullable(),
  /** فات الموعد وهو عندنا */
  isLate: z.boolean(),
  /** null إذا كُتب من هاتف آخر، فلا تظهر رسائله ولا يُرد عليه */
  key: z.uuid().nullable(),
  /** ما نفعله الآن. null بعد جوابنا */
  next: z.string().nullable(),
  lines: z.array(
    z.object({
      id,
      at: instant,
      kind: z.enum(OWN_TICKET_LINE_KINDS),
      isOurs: z.boolean(),
      note: z.string().nullable(),
    }),
  ),
  steps: z.array(z.enum(OWN_TICKET_STEPS)),
});
export type TrackReport = z.infer<typeof trackReportSchema>;

export const trackingSchema = z.object({
  number: z.string(),
  /** شحنة يجرب بها مبرمج المتجر. لا تُسلَّم */
  isTest: z.boolean(),
  shopName: z.string(),
  title: z.string(),
  note: z.string().nullable(),
  /** أين وصل في طريقه. null إذا توقف أو رجع */
  steps: z
    .array(z.object({ label: z.string(), state: z.enum(["done", "now", "next"]) }))
    .nullable(),
  /** اليوم الذي نصل فيه. null إذا لم يُحدد */
  comesOn: z.iso.date().nullable(),
  /** ساعات التوصيل في ذلك اليوم */
  hours: z.object({ from: z.number(), to: z.number() }).nullable(),
  amount: z.number().int(),
  /** ترتيبه في طلب من عدة طرود، ولكل طرد مبلغه */
  parcel: z.object({ no: z.number().int(), of: z.number().int() }).nullable(),
  /** بقية طرود طلبه، ولكل منها صفحته */
  siblings: z.array(z.object({ no: z.number().int(), title: z.string(), token: z.string() })),
  /** null قبل التسليم */
  deliveredAt: instant.nullable(),
  /** null بعد انتهاء الشحنة */
  mayOpen: z.boolean().nullable(),
  /** في اليوم الذي هي فيه في قائمته فقط */
  courier: z.object({ name: z.string(), phone: z.string() }).nullable(),
  /** ask يستطيع أن يرسل موقعه، وsent وصلنا ويستطيع أن يصححه */
  place: z.enum(["ask", "sent"]).nullable(),
  /** أيام يستطيع أن يختارها بدل موعده */
  days: z.array(z.iso.date()),
  /** يوم طلبه وينتظر موظفاً يؤكده */
  askedDay: z.iso.date().nullable(),
  problems: z.array(z.enum(CUSTOMER_PROBLEM_KINDS)),
  /** الوصل بعد التسليم */
  hasReceipt: z.boolean(),
  /** كُتب آخر الهاتف خطأ مرات، فتوقف البلاغ والوصل على هذا الرابط */
  isStopped: z.boolean(),
  /** هاتف الفرع الذي يوصلها */
  helpPhone: z.string().nullable(),
  reports: z.array(trackReportSchema),
  /** هل نكتب له عن شحناته؟ null إذا كانت الرسائل مطفأة، فلا يُسأل عنها */
  messages: z.enum(["on", "stopped"]).nullable(),
});
export type Tracking = z.infer<typeof trackingSchema>;

const PLACE_METERS = 300;
export const trackPlaceBody = z
  .object({
    lat: z.number().min(29).max(37.5),
    lng: z.number().min(38.5).max(49),
    /** الأبعد يرسل المندوب إلى حي آخر */
    accuracy: z
      .number()
      .min(0)
      .max(PLACE_METERS, "موقعك غير دقيق. شغّل الموقع في هاتفك واقترب من النافذة ثم حاول"),
  })
  .strict();
export type TrackPlaceBody = z.infer<typeof trackPlaceBody>;

export const trackDayBody = z.object({ requestId: z.uuid(), day: z.iso.date() }).strict();
export type TrackDayBody = z.infer<typeof trackDayBody>;

/** آخر أربعة أرقام من الهاتف الذي طُلبت به */
export const lastDigits = z
  .string()
  .transform((value) => toLatinDigits(value).trim())
  .pipe(z.string().regex(/^\d{4}$/, "اكتب أربعة أرقام"));

export const trackReportBody = z
  .object({
    /** يولده هاتف الزبون ويحفظه، وبه يقرأ البلاغ بعدها */
    requestId: z.uuid(),
    problem: z.enum(CUSTOMER_PROBLEM_KINDS, "اختر المشكلة"),
    digits: lastDigits,
    text: optionalText(1000),
    /** ما كتبه هذا الهاتف من قبل، فبلاغه المفتوح يُكمل ولا يُحسب من هاتف آخر */
    keys: reportKeys.default([]),
  })
  .strict();
export type TrackReportBody = z.infer<typeof trackReportBody>;

/** مفتاح البلاغ. null إذا كان مفتوحاً من هاتف آخر: أُضيف إليه ما كتبه ولا يقرؤه */
export const trackReportSentSchema = z.object({ key: z.uuid().nullable() });
export type TrackReportSent = z.infer<typeof trackReportSentSchema>;

export const trackReportParam = trackParam.extend({ key: z.uuid() });
export const trackStepBody = z.discriminatedUnion("step", [
  z.object({ step: z.literal("answer"), note: text(1000) }).strict(),
  z.object({ step: z.literal("reopen"), note: text(1000, 3) }).strict(),
  z.object({ step: z.literal("confirm"), rating: z.enum(TICKET_RATING_CODES).nullable() }).strict(),
]);
export type TrackStepBody = z.infer<typeof trackStepBody>;

export const trackReceiptBody = z.object({ digits: lastDigits }).strict();
/** رسائلنا إلى هاتفه، عن كل شحناته */
export const trackMessagesBody = z.object({ stop: z.boolean() }).strict();
