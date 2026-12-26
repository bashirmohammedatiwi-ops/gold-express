/** حد الطلبات لكل مستخدم، في القاعدة حتى لا يتضاعف مع كل سيرفر جديد */
import { sql } from "drizzle-orm";
import { onlyRow, type Tx } from "../../db/client.ts";
import { rateCounters } from "../../db/schema/index.ts";
import { AppError } from "../../lib/errors.ts";

const REQUESTS_PER_MINUTE = 1200;

/** يعدّ الطلب، ويرفضه إذا تجاوز صاحبه حد الدقيقة */
export async function countRequest(
  tx: Tx,
  userId: string,
  most = REQUESTS_PER_MINUTE,
): Promise<void> {
  // ضياع عدّاد دقيقة عند انقطاع الكهرباء لا يضر، فلا ننتظر القرص مع كل طلب
  await tx.execute(sql`set local synchronous_commit = off`);
  const old = sql`${rateCounters.since} < now() - interval '1 minute'`;
  const { hits } = onlyRow(
    await tx
      .insert(rateCounters)
      .values({ userId })
      .onConflictDoUpdate({
        target: rateCounters.userId,
        set: {
          hits: sql`case when ${old} then 1 else ${rateCounters.hits} + 1 end`,
          since: sql`case when ${old} then now() else ${rateCounters.since} end`,
        },
      })
      .returning({ hits: rateCounters.hits }),
  );
  if (hits > most) {
    throw new AppError(429, "rate_limited", "طلبات كثيرة، انتظر قليلاً");
  }
}
