/** ضم حساب مكرر إلى حساب التاجر الباقي */
import { z } from "zod";
import { id, idText, text } from "./fields.ts";

export const mergeQuery = z.object({ fromId: idText });
export const mergeBody = z.object({ fromId: id, reason: text(300, 3) });

/** ما سيتغير قبل أن يُضغط. الدفعات والكشوف القديمة لا تتغير، فلا تُذكر هنا */
export const mergePreviewSchema = z.object({
  from: z.object({ id, name: z.string(), phone: z.string(), branchName: z.string() }),
  /** متاجر تُفتح في الحساب الباقي، فيبقى لكل مكان اسمه */
  stores: z.array(z.string()),
  /** شحناته الجارية تكمل طريقها باسمه */
  open: z.number().int(),
  /** ما لم يُدفع له بعد، ويخرج في دفعات الحساب الباقي. null لمن لا يرى مال التجار */
  unpaid: z.number().int().nullable(),
  /** نظامه أو موقعه مربوط بهذا الحساب، ويحتاج مفتاحاً من الحساب الباقي */
  hasKey: z.boolean(),
  /** له أسعار غير السعر العام لا تنتقل معه */
  hasOwnPrices: z.boolean(),
  /** لماذا لا يُضم الآن. null يُضم */
  blocked: z.string().nullable(),
});
export type MergePreview = z.infer<typeof mergePreviewSchema>;
