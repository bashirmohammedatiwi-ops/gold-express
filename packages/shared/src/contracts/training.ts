/** نسخة التدريب: النظام نفسه ببيانات وهمية. رسائلها لا تُرسل، ويقرأها المتدرب من الشاشة */
import { z } from "zod";

export const trainingMessageSchema = z.object({
  /** هاتف، أو عنوان نظام التاجر */
  to: z.string(),
  text: z.string(),
  at: z.iso.datetime(),
});
export type TrainingMessage = z.infer<typeof trainingMessageSchema>;
