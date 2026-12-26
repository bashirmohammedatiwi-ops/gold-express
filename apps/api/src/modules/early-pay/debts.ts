/** كل ساعة: من صار عليه دين ومن سدده، ومن طال دينه فيتوقف «عند التسليم» له */
import { and, eq, isNull, sql } from "drizzle-orm";
import type { Db } from "../../db/client.ts";
import { earlyPays, merchantDebts, merchants } from "../../db/schema/index.ts";
import { inTurn } from "../../lib/in-turn.ts";
import { workplaceOf } from "../../lib/workplace.ts";
import { lockMerchantMoney } from "../payouts/dues.ts";
import { IS_RUNNING } from "../payouts/early-dues.ts";
import { pauseEarlyPay } from "./pause.ts";

export async function followDebts(db: Db): Promise<void> {
  await db.asSystem(async (tx) => {
    // الدين ما زادت به الخصومات على الجاهز. نقد لم يصل لا يسدده
    await tx.execute(sql`
      insert into merchant_debts (merchant_id)
      select merchant_id from merchant_dues
      where cash_at is not null and paid_at is null and void_at is null and payout_id is null
          and waits_for is null
        and merchant_id in (select merchant_id from merchant_dues
          where amount < 0 and paid_at is null and void_at is null and waits_for is null)
      group by merchant_id having sum(amount) < 0
      on conflict do nothing`);
    await tx.execute(sql`
      update merchant_debts d set until = now()
      where until is null and (select coalesce(sum(amount), 0) from merchant_dues
        where merchant_id = d.merchant_id and cash_at is not null and paid_at is null
          and void_at is null and payout_id is null
          and waits_for is null) >= 0`);
  });
  await pauseLongDebts(db);
}

async function pauseLongDebts(db: Db): Promise<void> {
  const owing = await db.asSystem((tx) =>
    tx
      .select({
        merchantId: earlyPays.merchantId,
        branchId: merchants.branchId,
        since: merchantDebts.since,
        decidedAt: sql`coalesce(${earlyPays.resumedAt}, ${earlyPays.startsAt})`.mapWith(
          earlyPays.startsAt,
        ),
      })
      .from(earlyPays)
      .innerJoin(merchants, eq(merchants.id, earlyPays.merchantId))
      .innerJoin(
        merchantDebts,
        and(eq(merchantDebts.merchantId, earlyPays.merchantId), isNull(merchantDebts.until)),
      )
      .where(IS_RUNNING),
  );
  // كل تاجر وحده، فلا تنتظر أقفالهم كلها معاملة واحدة
  await inTurn(owing, ({ merchantId, branchId, since, decidedAt }) =>
    db.asSystem(async (tx) => {
      const { rules } = await workplaceOf(tx, branchId);
      const tooLongAt = new Date(since.getTime() + rules.earlyPayDebtDays * 86_400_000);
      // قررت الإدارة وهي ترى هذا الدين، فلا يوقفه النظام به مرة ثانية
      if (tooLongAt > new Date() || (decidedAt && tooLongAt < decidedAt)) return;
      await lockMerchantMoney(tx, merchantId);
      await pauseEarlyPay(tx, merchantId, "debt");
    }),
  );
}
