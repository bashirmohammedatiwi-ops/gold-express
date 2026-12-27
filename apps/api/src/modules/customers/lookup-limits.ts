/** هل بقي للشخص والتاجر بحث، وهل بقي لهما كشف عناوين زبائن غيرهما؟ */
import { sql } from "drizzle-orm";
import { elevated, onlyRow, type Tx } from "../../db/client.ts";
import { customerCardSettings } from "../../db/schema/index.ts";
import type { AskedBy, Asker } from "./asker.ts";

/** التاجر الكبير يأخذ أكثر: هذا الضعف من معدل ما نستلمه منه يومياً */
const PICKUPS_FACTOR = 3;

type Usage = {
  user_minute: number;
  user_day: number;
  merchant_strangers: number;
  merchant_unused: number;
  unsaved: number;
  awaiting_pickup: number;
  never_picked_up: number;
};

export interface Limits {
  canSearch: boolean;
  /** البحث عن رقم ليس في سجل التاجر */
  canSearchStrangers: boolean;
  canShare: boolean;
  sharesAddresses: boolean;
  sharesScores: boolean;
  /** البحث القادم هو الذي يستحق تنبيه الإدارة */
  nextAlerts: boolean;
}

/** يقفل عدّ الشخص والتاجر حتى نهاية المعاملة، فلا يتجاوز الحدَّ طلبان معاً */
export async function holdLimits(
  tx: Tx,
  { personId, by }: Asker,
  merchantId: number,
): Promise<Limits> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${personId}, 0))`);
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtext('customer_lookups'), ${merchantId}::int)`,
  );
  return readLimits(tx, by, merchantId);
}

/** بلا قفل، لمن ينظر فقط */
export async function readLimits(tx: Tx, by: AskedBy, merchantId: number): Promise<Limits> {
  // حدودنا لا يقرؤها التاجر
  const most = onlyRow(await elevated(tx, () => tx.select().from(customerCardSettings)));
  const usage = await tx.execute<Usage>(
    sql`select * from customer_lookup_usage(
      ${by.actorId}::uuid, ${by.memberId}::int, ${merchantId}::int)`,
  );
  const used = onlyRow(usage.rows);

  /** الحد الثابت يكفي أغلب التجار، فلا نحسب المعدل إلا عند تجاوزه */
  const fitsMerchant = async (count: number, base: number) => {
    if (count < base) return true;
    const { rows } = await tx.execute<{ daily: string }>(
      sql`select merchant_daily_pickups(${merchantId}::int) as daily`,
    );
    return count < Number(onlyRow(rows).daily) * PICKUPS_FACTOR;
  };

  return {
    canSearch:
      used.user_minute < most.userSearchesPerMinute && used.user_day < most.userSearchesPerDay,
    canSearchStrangers: await fitsMerchant(used.merchant_strangers, most.merchantSearchesPerDay),
    canShare:
      used.unsaved < most.unsavedPerDay &&
      used.never_picked_up < most.neverPickedUp &&
      (await fitsMerchant(used.awaiting_pickup, most.awaitingPickup)),
    sharesAddresses: most.sharesAddresses,
    sharesScores: most.sharesScores,
    nextAlerts: used.merchant_unused + 1 === most.unusedSearchesAlert,
  };
}
