/** سجل التغييرات */
import { z } from "zod";
import { AUDIT_ACTION_CODES, AUDIT_GROUPS } from "../audit-actions.ts";
import { dayText, idText, writtenText } from "./fields.ts";
import { numberParam } from "./shipments.ts";

export const auditListQuery = z.object({
  group: z.enum(AUDIT_GROUPS).optional(),
  /** فعل واحد بعينه */
  action: z.enum(AUDIT_ACTION_CODES).optional(),
  /** اسم ما تغيّر كما يقرؤه الناس، مثل «الأجرة» */
  field: writtenText().max(80).optional(),
  /** شحنة يذكرها السطر */
  number: numberParam.shape.number.optional(),
  branchId: idText.optional(),
  /** ما فعله، وما فُعل بحسابه */
  userId: z.uuid().optional(),
  from: dayText.optional(),
  to: dayText.optional(),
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
  /** فعله وهو يغطي هذا الفرع بهذا الدور. null لعمله الأصلي */
  coverRole: z.string().nullable(),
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
