/** القضايا. الآن الفقدان وحده، وبقية الأنواع والتعويض في مرحلة المشاكل */
import { z } from "zod";
import { id, idText } from "./fields.ts";

export const CASE_KINDS = ["missing"] as const;
export const CASE_OUTCOMES = { found: "عُثر عليها", lost: "أُعلن فقدانها" } as const;
export type CaseOutcome = keyof typeof CASE_OUTCOMES;
export const CASE_OUTCOME_CODES = Object.keys(CASE_OUTCOMES) as [CaseOutcome, ...CaseOutcome[]];

export const caseSchema = z.object({
  id,
  kind: z.enum(CASE_KINDS),
  number: z.string(),
  branchName: z.string(),
  /** آخر من كانت بعهدته عند فتح القضية */
  heldByName: z.string(),
  value: z.number().int(),
  note: z.string(),
  openedByName: z.string(),
  openedAt: z.string(),
  closedAt: z.string().nullable(),
  outcome: z.enum(CASE_OUTCOME_CODES).nullable(),
});
export type Case = z.infer<typeof caseSchema>;
export const caseListQuery = z.object({
  branchId: idText.optional(),
  open: z.stringbool().optional(),
  cursor: idText.optional(),
});
export const caseListSchema = z.object({
  items: z.array(caseSchema),
  nextCursor: z.number().int().nullable(),
});
