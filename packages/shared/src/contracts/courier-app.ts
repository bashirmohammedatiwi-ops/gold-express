/** تطبيق المندوب: قائمة يومه كاملة ليعمل بها بلا إنترنت، ونتائجه عندما يعود الاتصال */
import { z } from "zod";
import { AMOUNT_KIND_CODES, AMOUNT_STATUS_CODES } from "../amounts.ts";
import { CHANGE_KINDS } from "../changes.ts";
import { RETURN_REASON_CODES } from "../custody.ts";
import { PHOTO_LIMITS } from "../photos.ts";
import { FAILURE_REASON_CODES } from "../shipment.ts";
import { COURIER_RESULTS, DAY_STATES } from "./couriers.ts";
import { stopProofSchema } from "./delivery-proof.ts";
import { amount, governorate, id, instant, optionalText } from "./fields.ts";

/** أين الشحنة من يومه */
export const STOP_STATES = {
  /** مُسحت له، ولم يوافق عليها بعد */
  offered: "تنتظر موافقتك",
  to_visit: "لم تصلها بعد",
  visited: "سُجلت نتيجتها",
  /** موعدها يوم آخر */
  later: "موعدها لاحقاً",
  /** لا تُسلَّم، وتعود إلى المخزن */
  returning: "تعود للمخزن",
} as const;
export type StopState = keyof typeof STOP_STATES;
export const STOP_STATE_CODES = Object.keys(STOP_STATES) as [StopState, ...StopState[]];

/** غيّره التاجر أو الزبون، ولا تُسجل نتيجتها قبل جواب المندوب */
export const stopChangeSchema = z.object({
  id,
  kind: z.enum(CHANGE_KINDS),
  before: z.string().nullable(),
  after: z.string().nullable(),
  dueAt: z.string().nullable(),
});

export const courierStopSchema = z.object({
  number: z.string(),
  state: z.enum(STOP_STATE_CODES),
  merchantName: z.string(),
  storeName: z.string().nullable(),
  recipientName: z.string().nullable(),
  phone: z.string(),
  phone2: z.string().nullable(),
  governorate,
  areaName: z.string().nullable(),
  address: z.string(),
  notes: z.string().nullable(),
  description: z.string().nullable(),
  pieces: z.number().int(),
  allowOpen: z.boolean(),
  codAmount: z.number().int(),
  /** الأكبر من مبلغها وقيمتها المعلنة */
  value: z.number().int(),
  proof: stopProofSchema,
  /** ترتيب هذه الزيارة */
  visit: z.number().int(),
  /** بقيت معه من يوم سابق */
  isFromBefore: z.boolean(),
  dayNumber: z.number().int(),
  failureReason: z.enum(FAILURE_REASON_CODES).nullable(),
  postponedTo: z.string().nullable(),
  /** آخر موعد يقبله الزبون، أو null إذا انتهت أيام تأجيلها */
  postponeUntil: z.string().nullable(),
  /** لماذا تعود إلى المخزن */
  returnReason: z.enum(RETURN_REASON_CODES).nullable(),
  changes: z.array(stopChangeSchema),
  /** ما يستلمه من الزبون عند التسليم بموافقة التاجر، بكلام جاهز */
  back: z.string().nullable(),
  /** آخر مبلغ طلبه المندوب في هذه الزيارة */
  askedAmount: z
    .object({
      kind: z.enum(AMOUNT_KIND_CODES),
      amount: z.number().int(),
      status: z.enum(AMOUNT_STATUS_CODES),
      dueAt: z.string().nullable(),
    })
    .nullable(),
});
export type CourierStop = z.infer<typeof courierStopSchema>;

export const courierAppDaySchema = z.object({
  /** ساعة السيرفر عند القراءة. تعود مع كل نتيجة، فيُعرف ما كان في الهاتف لحظتها */
  at: z.string(),
  courierId: z.uuid(),
  courierName: z.string(),
  branchName: z.string(),
  branchPhone: z.string().nullable(),
  day: z.string(),
  state: z.enum(DAY_STATES),
  offer: z.object({ fresh: z.number().int(), kept: z.number().int(), amount: z.number().int() }),
  delivered: z.number().int(),
  /** ما قبضه ولم يسلّمه بعد */
  cash: z.number().int(),
  maxVisits: z.number().int(),
  stops: z.array(courierStopSchema),
});
export type CourierAppDay = z.infer<typeof courierAppDaySchema>;

const resultBody = z
  .object({
    /** يولده الهاتف عند الضغط، فلا تُسجل مرتين إذا أُرسلت مرتين */
    requestId: z.uuid(),
    number: z.string().max(40),
    result: z.enum(COURIER_RESULTS),
    /** بساعة الهاتف. تُصحح بفرقها عن ساعة السيرفر */
    at: instant,
    /** ساعة آخر قائمة وصلت الهاتف قبلها */
    knownAt: instant,
    /** ما قبضه من الزبون، للتسليم */
    collected: amount.optional(),
    reason: z.enum(FAILURE_REASON_CODES).optional(),
    postponedTo: z.iso.date().optional(),
    note: optionalText(400).optional(),
    /** ما صُوّر عند الباب. ملفاتها تصل بعدها عندما يسمح الاتصال */
    photos: z.array(z.uuid()).max(PHOTO_LIMITS.perVisit).optional(),
    lat: z.number().min(-90).max(90).optional(),
    lng: z.number().min(-180).max(180).optional(),
  })
  .strict()
  .refine(({ result, collected }) => (result === "deliver") === (collected !== undefined), {
    path: ["collected"],
    message: "التسليم معه ما قُبض",
  });
export type CourierResultBody = z.output<typeof resultBody>;

/** أكثر من يوم كامل بلا إنترنت يُرسل على دفعات */
export const RESULTS_AT_ONCE = 50;
export const courierResultsBody = z
  .object({
    /** ساعة الهاتف الآن */
    sentAt: instant,
    results: z.array(resultBody).min(1).max(RESULTS_AT_ONCE),
  })
  .strict();

export const RESULT_OUTCOMES = [
  "saved",
  /** لا تُقبل كما هي. تعود إلى القائمة ويسجلها من جديد */
  "again",
  /** حُفظت كما كتبها، وينظر فيها المشرف قبل الإقفال */
  "supervisor",
] as const;
export const courierResultAnswerSchema = z.object({
  requestId: z.uuid(),
  outcome: z.enum(RESULT_OUTCOMES),
  /** لماذا لم تُحفظ */
  message: z.string().nullable(),
});
export type CourierResultAnswer = z.infer<typeof courierResultAnswerSchema>;
export const courierResultsSchema = z.array(courierResultAnswerSchema);
