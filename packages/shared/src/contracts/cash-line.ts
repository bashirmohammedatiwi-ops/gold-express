/** أين النقد الآن: من يد المندوب إلى صندوق الإدارة، ومن يحمل الأقدم في كل محطة */
import { z } from "zod";
import { idText } from "./fields.ts";

export const CASH_STOPS = {
  couriers: "بذمة المندوبين",
  branches: "صناديق الفروع",
  on_the_way: "في الطريق",
  company: "صندوق الإدارة",
} as const;
export type CashStopCode = keyof typeof CASH_STOPS;
export const CASH_STOP_CODES = Object.keys(CASH_STOPS) as [CashStopCode, ...CashStopCode[]];

export const cashStopSchema = z.object({
  code: z.enum(CASH_STOP_CODES),
  /** null مخفي عمن يعدّ نقد المندوبين أو يشهد عليه، حتى يُعدّ */
  amount: z.number().int().nullable(),
  count: z.number().int(),
  /** الأقدم أولاً. الصندوق بلا وقت، فأصحابه من الأكبر مبلغاً */
  holders: z.array(
    z.object({
      userId: z.uuid(),
      name: z.string(),
      branchName: z.string().nullable(),
      amount: z.number().int().nullable(),
      since: z.string().nullable(),
    }),
  ),
});
export type CashStop = z.infer<typeof cashStopSchema>;
export const cashLineQuery = z.object({ branchId: idText.optional() });
