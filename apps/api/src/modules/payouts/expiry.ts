/** دفعة وافقنا عليها ولم يستلمها التاجر سبعة أيام: تُلغى ويعود مالها متاحاً لدفعة جديدة */
import { and, eq, lt } from "drizzle-orm";
import type { Db } from "../../db/client.ts";
import { payouts } from "../../db/schema/index.ts";
import { writeAudit } from "../../lib/audit.ts";
import { inTurn } from "../../lib/in-turn.ts";
import { lockMerchantMoney, release } from "./dues.ts";

const CLAIM_DAYS = 7;
const NOTE = `لم يستلمها التاجر خلال ${CLAIM_DAYS} أيام`;
const NO_REQUEST = { ip: "", userAgent: null };

export async function expireUnclaimed(db: Db): Promise<void> {
  const unclaimed = and(
    eq(payouts.status, "approved"),
    lt(payouts.approvedAt, new Date(Date.now() - CLAIM_DAYS * 86_400_000)),
  );
  const found = await db.asSystem((tx) =>
    tx.select({ id: payouts.id, merchantId: payouts.merchantId }).from(payouts).where(unclaimed),
  );
  // كل دفعة وحدها، فلا تنتظر مئات الأقفال معاملة واحدة
  await inTurn(found, ({ id, merchantId }) =>
    db.asSystem(async (tx) => {
      await lockMerchantMoney(tx, merchantId);
      const [row] = await tx
        .update(payouts)
        .set({ status: "cancelled", note: NOTE, endedAt: new Date() })
        .where(and(eq(payouts.id, id), unclaimed))
        .returning();
      if (!row) return;
      await release(tx, id);
      await writeAudit(tx, NO_REQUEST, {
        actor: null,
        action: "payout.cancelled",
        entity: { id, label: row.merchantName },
        branchId: row.branchId,
        after: { note: NOTE },
      });
    }),
  );
}
