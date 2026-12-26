/** دفعات انتهت مهلتها: تُلغى ويعود مالها متاحاً لدفعة جديدة */
import { and, eq, isNull, lt, type SQL } from "drizzle-orm";
import type { Db } from "../../db/client.ts";
import { payouts } from "../../db/schema/index.ts";
import { NO_REQUEST, writeAudit } from "../../lib/audit.ts";
import { inTurn } from "../../lib/in-turn.ts";
import { lockMerchantMoney, release } from "./dues.ts";

/** وافقنا عليها ولم يستلمها التاجر */
const CLAIM_DAYS = 7;
const NOTE = `لم يستلمها التاجر خلال ${CLAIM_DAYS} أيام`;

export const expireUnclaimed = (db: Db): Promise<void> =>
  cancelEach(
    db,
    and(
      eq(payouts.status, "approved"),
      isNull(payouts.ownerBy),
      lt(payouts.approvedAt, new Date(Date.now() - CLAIM_DAYS * 86_400_000)),
    ),
    NOTE,
  );

/** خرج طالبها من عمله، ولم يؤكدها صاحب الحساب في موعده */
export const expireUnconfirmed = (db: Db): Promise<void> =>
  cancelEach(db, lt(payouts.ownerBy, new Date()), "لم يؤكدها صاحب الحساب في الموعد");

async function cancelEach(db: Db, isLate: SQL | undefined, note: string): Promise<void> {
  const found = await db.asSystem((tx) =>
    tx.select({ id: payouts.id, merchantId: payouts.merchantId }).from(payouts).where(isLate),
  );
  // كل دفعة وحدها، فلا تنتظر مئات الأقفال معاملة واحدة
  await inTurn(found, ({ id, merchantId }) =>
    db.asSystem(async (tx) => {
      await lockMerchantMoney(tx, merchantId);
      const [row] = await tx
        .update(payouts)
        .set({ status: "cancelled", note, ownerBy: null, endedAt: new Date() })
        .where(and(eq(payouts.id, id), isLate))
        .returning();
      if (!row) return;
      await release(tx, id);
      await writeAudit(tx, NO_REQUEST, {
        actor: null,
        action: "payout.cancelled",
        entity: { id, label: row.merchantName },
        branchId: row.branchId,
        after: { note },
      });
    }),
  );
}
