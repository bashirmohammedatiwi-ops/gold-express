/** عمل المخزن الآن: كل ما ينتظر المسح في الفرع، مرتباً كما يجب أن يُنجز */
import { z } from "zod";
import { idText } from "./fields.ts";
import { SCAN_KINDS } from "./scans.ts";

export const storeWorkItemSchema = z.object({
  kind: z.enum(SCAN_KINDS),
  /** الفرع الآخر أو المندوب أو التاجر. null لعمل المخزن كله */
  subject: z.string().nullable(),
  /** ما يُفتح به المسح: الرحلة أو المندوب أو التاجر. null في التحميل يعني أن الرحلة لم تُفتح بعد */
  subjectId: z.string().nullable(),
  /** فرع الوجهة في التحميل، لتُفتح له رحلة */
  toBranchId: z.number().int().nullable(),
  waiting: z.number().int(),
  done: z.number().int(),
  /** موعد الرحلة */
  at: z.string().nullable(),
  isLate: z.boolean(),
});
export type StoreWorkItem = z.infer<typeof storeWorkItemSchema>;
export const storeWorkQuery = z.object({ branchId: idText });
