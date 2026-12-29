/** صورة رُفعت: تُرفع وحدها أولاً، ثم يُرسل رقمها مع ما صُورت له */
import { z } from "zod";
import { PHOTO_LIMITS } from "../photos.ts";
import { id, instant } from "./fields.ts";

export const photoSentQuery = z.object({
  /** وقت التقاطها من التطبيق. يغيب إذا اختارها من صور الهاتف */
  takenAt: z.iso.datetime().optional(),
});

export const photoSchema = z.object({
  id,
  /** null: من صور الهاتف، فلا نعرف متى التُقطت */
  takenAt: instant.nullable(),
  sentAt: instant,
});
export type Photo = z.infer<typeof photoSchema>;

/** كما يراها موظفنا: الملف نفسه قد يصل مع بلاغين، ويقرر هو ماذا يعني ذلك */
export const evidencePhotoSchema = photoSchema.extend({
  /** طلب آخر للتاجر نفسه وصل معه الملف نفسه */
  alsoInTicket: id.nullable(),
});
export type EvidencePhoto = z.infer<typeof evidencePhotoSchema>;

export const PHOTO_SIZES = ["small", "full"] as const;
export type PhotoSize = (typeof PHOTO_SIZES)[number];
export const photoFileQuery = z.object({ size: z.enum(PHOTO_SIZES).default("full") });

export const photoIds = z
  .array(id)
  .max(PHOTO_LIMITS.perMessage, `أكثر ما يُرسل مرة واحدة ${PHOTO_LIMITS.perMessage} صور`);
/** صُوّرت البضاعة قبل حفظ شحنتها */
export const parcelPhotoIds = z
  .array(id)
  .max(PHOTO_LIMITS.perParcel, `تكفي ${PHOTO_LIMITS.perParcel} صور لهذه الشحنة`);
