/** حركات صناديق الفرع، وما أشّر عليه المدير منها. المؤشر عليه يُفصل عن التوريد والباقي يكمل */
import { z } from "zod";
import { ENTRY_KIND_CODES } from "../money.ts";
import { id, idText, text } from "./fields.ts";

/** رقم القيد أكبر من حد الأرقام العادية */
const entryId = z.number().int().positive();

export const boxFlagSchema = z.object({
  id,
  entryId,
  branchName: z.string(),
  amount: z.number().int(),
  reason: z.string(),
  flaggedByName: z.string(),
  flaggedAt: z.string(),
  explanation: z.string().nullable(),
  explainedByName: z.string().nullable(),
  clearedByName: z.string().nullable(),
  clearedAt: z.string().nullable(),
  canExplain: z.boolean(),
  canClear: z.boolean(),
});
export type BoxFlag = z.infer<typeof boxFlagSchema>;
export const boxFlagListQuery = z.object({
  branchId: idText.optional(),
  open: z.stringbool().optional(),
  cursor: idText.optional(),
});
export const boxFlagListSchema = z.object({
  items: z.array(boxFlagSchema),
  nextCursor: z.number().int().nullable(),
});
export const boxFlagBody = z.object({ entryId, reason: text(400, 3) });
export const boxFlagExplainBody = z.object({ explanation: text(400, 3) });

export const boxMoveSchema = z.object({
  entryId,
  at: z.string(),
  kind: z.enum(ENTRY_KIND_CODES),
  boxOwnerName: z.string().nullable(),
  /** ما دخل الصندوق. السالب خرج منه */
  amount: z.number().int(),
  actorName: z.string().nullable(),
  note: z.string().nullable(),
  flagId: id.nullable(),
});
export type BoxMove = z.infer<typeof boxMoveSchema>;
export const boxMoveListQuery = z.object({
  branchId: idText,
  cursor: z.coerce.number().int().positive().optional(),
});
export const boxMoveListSchema = z.object({
  items: z.array(boxMoveSchema),
  nextCursor: z.number().int().nullable(),
});
