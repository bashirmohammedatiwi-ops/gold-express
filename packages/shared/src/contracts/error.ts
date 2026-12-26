/** شكل كل خطأ يرجعه السيرفر */
import { z } from "zod";

/** شحنة من عدة شحنات يطابقها ما مُسح. code يُرسل بدل الممسوح إذا اختيرت */
export const parcelChoiceSchema = z.object({
  code: z.string(),
  number: z.string(),
  recipientName: z.string().nullable(),
  merchantName: z.string().nullable(),
  /** اسم فرعها إذا لم تكن من شحنات هذا الفرع، وعندها لا يظهر اسم */
  branchName: z.string().nullable(),
});
export type ParcelChoice = z.infer<typeof parcelChoiceSchema>;
/** رقمنا نحن، لا رقم قديم يشبهه */
export const OUR_NUMBER = "=";

export const errorSchema = z.object({
  code: z.string(),
  message: z.string(),
  fields: z.record(z.string(), z.string()).optional(),
  choices: z.array(parcelChoiceSchema).optional(),
});
export type ApiError = z.infer<typeof errorSchema>;
