/** من لم يدخل مدة طويلة يتوقف حسابه، ويعيده صاحب الحساب بضغطة */
import { IDLE_DAYS } from "@dahab/shared";
import { and, inArray, ne, sql } from "drizzle-orm";
import type { Db } from "../../db/client.ts";
import { merchantMembers, merchantSessions } from "../../db/schema/index.ts";
import { NO_REQUEST, writeAudit } from "../../lib/audit.ts";
import type { Events } from "../../lib/events.ts";
import { BATCH } from "../../lib/in-turn.ts";
import { IS_WORKING } from "./places.ts";

/** كل ساعة. ما زاد عن الدفعة يأتي دوره في الساعة التالية */
export function stopIdleMembers(db: Db, events: Pick<Events, "member">): Promise<void> {
  return db.asSystem(async (tx) => {
    const idle = await tx
      .select()
      .from(merchantMembers)
      .where(
        and(
          IS_WORKING,
          ne(merchantMembers.job, "owner"),
          sql`coalesce(${merchantMembers.lastSeenAt}, ${merchantMembers.joinedAt})
            < now() - make_interval(days => ${IDLE_DAYS})`,
        ),
      )
      .limit(BATCH)
      .for("update", { skipLocked: true });
    if (idle.length === 0) return;
    const ids = idle.map(({ id }) => id);
    await tx
      .update(merchantMembers)
      .set({ stoppedAt: new Date(), stopReason: "idle" })
      .where(inArray(merchantMembers.id, ids));
    await tx.delete(merchantSessions).where(inArray(merchantSessions.memberId, ids));
    for (const { id, fullName, merchantId } of idle) {
      await writeAudit(tx, NO_REQUEST, {
        actor: null,
        merchantId,
        action: "team.stopped",
        entity: { id, label: fullName },
        after: { reason: `لم يدخل ${IDLE_DAYS} يوماً` },
      });
      await events.member(tx, id);
    }
  });
}
