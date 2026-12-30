/** «حسابي» في هاتف المندوب: كل يوم وعمولته، وما نقص فيه، واعتراضه عليه */
import { z } from "zod";
import { id, instant, writtenText } from "./fields.ts";

/** شهر كامل برقم واحد: 202612 هو الشهر 12 من 2026 */
const month = z.coerce
  .number()
  .int()
  .refine((value) => value > 202_000 && value % 100 >= 1 && value % 100 <= 12, {
    message: "اكتب الشهر هكذا: 202612",
  });

/** بلا شهر: الشهر الحالي */
export const ownDaysQuery = z.object({ cursor: month.optional() });

/** عدّ نقد أُقفل في ذلك اليوم */
export const ownDayClosingSchema = z.object({
  id,
  counted: z.number().int(),
  /** السالب نقص */
  difference: z.number().int(),
  /** حُسمت قضية الفرق */
  isSettled: z.boolean(),
  objectedAt: instant.nullable(),
  canObject: z.boolean(),
});
export type OwnDayClosing = z.infer<typeof ownDayClosingSchema>;

export const ownPastDaySchema = z.object({
  day: z.iso.date(),
  delivered: z.number().int(),
  /** ما استحقه عن تسليماته، سواء أخذه من نقده أو يُدفع له لاحقاً */
  commission: z.number().int(),
  /** أجره عن الشحنات التي استلمها من التجار في ذلك اليوم */
  pickupPay: z.number().int(),
  closings: z.array(ownDayClosingSchema),
});
export type OwnPastDay = z.infer<typeof ownPastDaySchema>;

export const ownDaysSchema = z.object({
  items: z.array(ownPastDaySchema),
  /** الشهر الذي قبله، أو null إذا لم يسلّم قبله شيئاً */
  nextCursor: z.number().int().nullable(),
});
export type OwnDays = z.infer<typeof ownDaysSchema>;

export const objectionBody = z
  .object({ note: writtenText().min(3, "اكتب ما حدث").max(400) })
  .strict();
