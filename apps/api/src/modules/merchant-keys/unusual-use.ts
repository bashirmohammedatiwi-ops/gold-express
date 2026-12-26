/** قفزة مفاجئة في عدد الشحنات: خطأ في برنامج المتجر، أو مفتاح سُرق. يتوقف المفتاح حتى يعيده صاحبه */
import { counted, isoDayOf } from "@dahab/shared";
import { eq, sql } from "drizzle-orm";
import { type Db, onlyRow, type Tx } from "../../db/client.ts";
import { merchantKeys } from "../../db/schema/index.ts";
import { NO_REQUEST, writeAudit } from "../../lib/audit.ts";
import type { Member } from "../../lib/member.ts";

/** لا نسأل قبلها، ثم نسأل عند كل مثلها. تاجر جديد يبدأ بيوم كبير لا يتوقف */
const STEP = 500;
/** كم ضعفاً لأكبر يوم عنده في الشهر الماضي */
const TIMES = 5;

export async function countCreated(db: Db, member: Member, count: number): Promise<void> {
  if (count === 0) return;
  await db.asSystem(async (tx) => {
    const today = isoDayOf(new Date());
    const { total, trustedDay } = onlyRow(
      await tx
        .update(merchantKeys)
        .set({
          createdThatDay: sql`case when ${merchantKeys.countedDay} = ${today}
            then ${merchantKeys.createdThatDay} else 0 end + ${count}`,
          countedDay: today,
        })
        .where(eq(merchantKeys.memberId, member.id))
        .returning({ total: merchantKeys.createdThatDay, trustedDay: merchantKeys.trustedDay }),
    );
    const isNewStep = Math.floor(total / STEP) > Math.floor((total - count) / STEP);
    if (!isNewStep || trustedDay === today) return;
    if (total <= TIMES * (await biggestDay(tx, member.merchantId))) return;
    await tx
      .update(merchantKeys)
      .set({ pausedAt: new Date() })
      .where(eq(merchantKeys.memberId, member.id));
    await writeAudit(tx, NO_REQUEST, {
      ...{ actor: null, merchantId: member.merchantId, branchId: member.branchId },
      action: "key.paused",
      entity: { id: member.id, label: member.fullName },
      after: { reason: `أنشأ ${counted(total, "shipment", "object")} في يوم واحد` },
    });
  });
}

/** قبل اليوم. وأقله الحد الذي نبدأ منه */
async function biggestDay(tx: Tx, merchantId: number): Promise<number> {
  const { rows } = await tx.execute<{ most: number }>(sql`
    select coalesce(max(n), 0)::int as most from (
      select count(*) as n from shipments
      where merchant_id = ${merchantId} and created_at > now() - interval '30 days'
        and created_at < date_trunc('day', now() at time zone 'Asia/Baghdad')
          at time zone 'Asia/Baghdad'
      group by (created_at at time zone 'Asia/Baghdad')::date) days`);
  return Math.max(onlyRow(rows).most, STEP / TIMES);
}
