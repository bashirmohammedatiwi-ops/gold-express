/** ما وقف خارج عدد الاستلام: تغليف ضعيف ينتظر التاجر، وقيمة عالية تنتظر المدير */
import { z } from "zod";
import { PICKUP_CHECK_ANSWER_CODES, PICKUP_CHECK_KINDS } from "../pickup-checks.ts";
import { isShipmentNumber } from "../shipment-number.ts";
import { id, text } from "./fields.ts";
import { photoSchema } from "./photos.ts";

const number = z.string().refine(isShipmentNumber, "رقم شحنة غير صحيح");
/** يولده هاتف المندوب، ويصل ملف الصورة بعده */
const photoId = z.uuid();

export const asideBody = z.object({ number }).strict();
export const packingCheckBody = z.object({ number, photoId }).strict();
export const valueCheckBody = z
  .object({
    number,
    photoId,
    seal: z.string().regex(/^\d{4,20}$/, "اكتب رقم الختم كما هو على الكيس"),
  })
  .strict();
/** التاجر بلا تطبيق ووافق أن تُرسل كما هي */
export const packingAgreedBody = z.object({ number, receiverName: text(120, 3) }).strict();
export const packingAnswerBody = z.object({ agrees: z.boolean() }).strict();
/** معه القيمة التي رآها المدير. إذا رفعها التاجر وهو ينظر يراها أولاً */
export const valueAnswerBody = packingAnswerBody.extend({ value: z.number().int() }).strict();

/** كما يراها المندوب في كشفه */
export const pickupCheckSchema = z.object({
  number: z.string(),
  recipientName: z.string().nullable(),
  areaName: z.string().nullable(),
  kind: z.enum(PICKUP_CHECK_KINDS),
  /** للقيمة العالية وحدها */
  value: z.number().int().nullable(),
  seal: z.string().nullable(),
  /** ما بقي على المندوب نفسه: الصورة والختم */
  needsPhoto: z.boolean(),
  answer: z.enum(PICKUP_CHECK_ANSWER_CODES).nullable(),
});

/** تنتظر مدير الفرع، والمندوب واقف عند التاجر */
export const valueCheckSchema = z.object({
  id,
  number: z.string(),
  merchantName: z.string(),
  branchId: id,
  recipientName: z.string().nullable(),
  value: z.number().int(),
  seal: z.string(),
  /** null لم يصل ملفها بعد */
  photo: photoSchema.nullable(),
  askedByName: z.string(),
  askedAt: z.string(),
});
export type ValueCheck = z.infer<typeof valueCheckSchema>;

/** تنتظر جواب التاجر عن تغليفها */
export const ownPackingCheckSchema = z.object({
  id,
  number: z.string(),
  recipientName: z.string().nullable(),
  storeName: z.string().nullable(),
  courierName: z.string(),
  photoId: id.nullable(),
});
export type OwnPackingCheck = z.infer<typeof ownPackingCheckSchema>;

/** ما حدث للشحنة عند استلامها، لمن يفتحها بعد ذلك */
export const shipmentPickupCheckSchema = z.object({
  id,
  kind: z.enum(PICKUP_CHECK_KINDS),
  value: z.number().int().nullable(),
  seal: z.string().nullable(),
  photo: photoSchema.nullable(),
  askedByName: z.string(),
  askedAt: z.string(),
  answer: z.enum(PICKUP_CHECK_ANSWER_CODES).nullable(),
  answeredByName: z.string().nullable(),
  answeredAt: z.string().nullable(),
  /** أجاب التاجر من تطبيقه، لا اسم كتبه المندوب */
  byApp: z.boolean(),
});
export type ShipmentPickupCheck = z.infer<typeof shipmentPickupCheckSchema>;
