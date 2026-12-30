/** مؤشرات الاستعادة للإدارة العامة. لا تعرض أسماء ملفات النسخ أو أماكن حفظها. */
import { z } from "zod";

const recoveryStatus = z.enum([
  "training",
  "not_enabled",
  "never",
  "overdue",
  "current",
  "failed",
  "clock_skew",
]);
const recoveryCheck = z.object({
  status: recoveryStatus,
  okAt: z.iso.datetime().nullable(),
  failingSince: z.iso.datetime().nullable(),
  maxAgeMinutes: z.number().int().positive(),
});
export const systemRecoverySchema = z.object({
  checkedAt: z.iso.datetime(),
  backup: recoveryCheck,
  restoreTest: recoveryCheck,
  archive: recoveryCheck,
});

export type RecoveryStatus = z.infer<typeof recoveryStatus>;
export type RecoveryCheck = z.infer<typeof recoveryCheck>;
export type SystemRecovery = z.infer<typeof systemRecoverySchema>;
