/** الإدخال المتتابع: وصل بعد وصل، وما ثُبّت يبقى للذي بعده */
import { z } from "zod";
import { ASSIGN_QUESTION_CODES } from "./bulk.ts";
import { shipmentCreateBody } from "./shipments.ts";

export const quickEntryBody = shipmentCreateBody
  .extend({
    /** الطرد أمام من يكتب، فيدخل المخزن مع حفظه */
    isHere: z.boolean().default(false),
    /** يدخل قائمته اليوم. بلا مندوب توزعها الخطة كغيرها */
    courierId: z.uuid().nullable().default(null),
    /** ما وافق عليه من أسئلة الإسناد بعد أن قرأها */
    accepted: z.array(z.enum(ASSIGN_QUESTION_CODES)).default([]),
  })
  .refine(({ courierId, isHere }) => courierId === null || isHere, {
    path: ["courierId"],
    message: "لا تُسند إلى مندوب قبل أن تدخل المخزن",
  });

/** ما أدخله بيده اليوم، بلا ما تراجع عنه */
export const entriesTodaySchema = z.object({
  count: z.number().int(),
  /** numbers كل طرود الطلب إذا كانت أكثر من طرد، فتُطبع ملصقاتها معاً */
  last: z
    .object({
      number: z.string(),
      reference: z.string().nullable(),
      numbers: z.array(z.string()),
    })
    .nullable(),
});
export type EntriesToday = z.infer<typeof entriesTodaySchema>;

export const undoEntryBody = z.object({ requestId: z.uuid() });
