/** قراءة إشارات النسخ والاستعادة دون تشغيلهما أو الوصول إلى محتوى النسخ. */
import {
  can,
  type RecoveryCheck,
  type RecoveryStatus,
  SYSTEM_PERMISSION,
  type SystemRecovery,
} from "@dahab/shared";
import { inArray } from "drizzle-orm";
import type { Db } from "../../db/client.ts";
import { systemSigns } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { forbidden } from "../../lib/errors.ts";
import { archiveSign, LIMITS } from "./alarms.ts";

type Sign = Pick<typeof systemSigns.$inferSelect, "okAt" | "failingSince">;

export function recoveryCheck(
  now: Date,
  limit: number,
  sign: Sign | undefined,
  inactive?: "training" | "not_enabled",
): RecoveryCheck {
  const okAt = sign?.okAt ?? null;
  const failure = sign?.failingSince ?? null;
  const failingSince = failure && (!okAt || failure >= okAt) ? failure : null;
  const status = (): RecoveryStatus => {
    if (inactive) return inactive;
    if ((okAt && okAt > now) || (failingSince && failingSince > now)) return "clock_skew";
    if (failingSince) return "failed";
    if (!okAt) return "never";
    return now.getTime() - okAt.getTime() > limit ? "overdue" : "current";
  };
  return {
    status: status(),
    okAt: inactive ? null : (okAt?.toISOString() ?? null),
    failingSince: inactive ? null : (failingSince?.toISOString() ?? null),
    maxAgeMinutes: limit / 60_000,
  };
}

export async function recoveryNow(
  db: Db,
  actor: Actor,
  training: boolean,
): Promise<SystemRecovery> {
  if (actor.scope !== "company" || !can(actor, SYSTEM_PERMISSION)) throw forbidden();
  // سياسة system_signs تحصر القراءة بالمراقب الداخلي. لا نقبل مفاتيح من الطلب.
  return db.asSystem(async (tx) => {
    const rows = await tx
      .select()
      .from(systemSigns)
      .where(inArray(systemSigns.key, ["backup", "restore_test"]));
    const signs = new Map(rows.map((row) => [row.key, row]));
    const archive = await archiveSign(tx);
    const now = new Date();
    const skipped = training ? "training" : undefined;
    return {
      checkedAt: now.toISOString(),
      backup: recoveryCheck(now, LIMITS.backup, signs.get("backup"), skipped),
      restoreTest: recoveryCheck(now, LIMITS.restore, signs.get("restore_test"), skipped),
      archive: recoveryCheck(
        now,
        LIMITS.archive,
        {
          okAt: archive.last,
          failingSince: archive.failed,
        },
        archive.is_on ? undefined : "not_enabled",
      ),
    };
  });
}
