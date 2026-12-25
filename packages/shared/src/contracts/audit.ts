/** سجل التغييرات */
import { z } from "zod";
import { AUDIT_ACTION_CODES } from "../audit-actions.ts";
import { idText } from "./fields.ts";

export const auditListQuery = z.object({
  group: z
    .enum(["auth", "branch", "region", "user", "merchant", "area", "price", "shipment", "station"])
    .optional(),
  branchId: idText.optional(),
  userId: z.uuid().optional(),
  cursor: z.coerce.number().int().positive().optional(),
});
export const auditEntrySchema = z.object({
  id: z.number().int(),
  at: z.string(),
  action: z.enum(AUDIT_ACTION_CODES),
  actorName: z.string().nullable(),
  /** المنفذ غيّر حسابه هو */
  onSelf: z.boolean(),
  entityLabel: z.string().nullable(),
  branchName: z.string().nullable(),
  before: z.record(z.string(), z.unknown()).nullable(),
  after: z.record(z.string(), z.unknown()).nullable(),
  ip: z.string().nullable(),
});
export type AuditEntry = z.infer<typeof auditEntrySchema>;
export const auditListSchema = z.object({
  items: z.array(auditEntrySchema),
  nextCursor: z.number().int().nullable(),
});
export type AuditList = z.infer<typeof auditListSchema>;
