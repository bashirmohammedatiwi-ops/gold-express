/** ملف المناطق أو الأسعار: يُفحص أولاً ويُعرض ما سيتغير، ثم يُحفظ كله أو لا يُحفظ منه شيء */
import { z } from "zod";
import { idText, instant } from "./fields.ts";

export const setupFileQuery = z.object({
  /** بدونه يُفحص الملف ولا يُحفظ */
  save: z.stringbool().default(false),
});
export const priceFileQuery = setupFileQuery.extend({
  priceListId: idText.optional(),
  effectiveFrom: instant.optional(),
});

export const setupResultSchema = z.object({
  isSaved: z.boolean(),
  added: z.number().int(),
  changed: z.number().int(),
  same: z.number().int(),
  /** تحت الحد، فتنتظر موافقة شخص ثانٍ */
  waiting: z.number().int(),
  refused: z.number().int(),
  /** أولها، بأرقام أسطرها في الملف */
  problems: z.array(z.object({ line: z.number().int(), problem: z.string() })),
});
export type SetupResult = z.infer<typeof setupResultSchema>;
