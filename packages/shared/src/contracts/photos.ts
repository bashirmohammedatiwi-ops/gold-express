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

export const PHOTO_SIZES = ["small", "full"] as const;
export type PhotoSize = (typeof PHOTO_SIZES)[number];
export const photoFileQuery = z.object({ size: z.enum(PHOTO_SIZES).default("full") });

export const photoIds = z
  .array(id)
  .max(PHOTO_LIMITS.perMessage, `أكثر ما يُرسل مرة واحدة ${PHOTO_LIMITS.perMessage} صور`);
