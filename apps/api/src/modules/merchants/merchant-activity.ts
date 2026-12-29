/** عمل التاجر معنا في آخر 12 أسبوعاً. كله من فهارس التاجر، فلا يبطئه حجم الشركة */
import {
  ACTIVITY_WEEKS,
  addDays,
  can,
  daysBetween,
  fadingOf,
  isoDayOf,
  type MerchantActivity,
} from "@dahab/shared";
import { and, count, desc, eq, isNull, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { Db, Tx } from "../../db/client.ts";
import { merchants, reasons, shipments } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { notFound } from "../../lib/errors.ts";
import { merchantsInScope } from "../../lib/scope.ts";
import { profitFrom } from "../money-reports/profits.ts";
import { onDays } from "../shipments/shipment-filters.ts";

export const merchantActivity = (db: Db, actor: Actor, id: number): Promise<MerchantActivity> =>
  db.asActor(actor, async (tx) => {
    const [merchant] = await tx
      .select({ isActive: merchants.isActive })
      .from(merchants)
      .where(and(eq(merchants.id, id), merchantsInScope(actor)));
    if (!merchant) throw notFound("التاجر");
    const to = isoDayOf(new Date());
    const from = addDays(to, 1 - ACTIVITY_WEEKS * 7);
    const weeks = await weeksOf(tx, id, { from, to });
    const sent = weeks.map((week) => week.sent);
    const sum = (numbers: number[]) => numbers.reduce((total, one) => total + one, 0);
    return {
      ...{ from, to, weeks },
      returns: {
        sent: sum(sent),
        returned: sum(weeks.map(({ returned }) => returned)),
        reasons: await reasonsOf(tx, id, { from, to }),
      },
      fading: merchant.isActive ? fadingOf(sent, await silentDays(tx, id, to)) : null,
      profit: can(actor, "money.read") ? await profitFrom(tx, actor, id, { from, to }) : null,
    };
  });

interface Days {
  from: string;
  to: string;
}
/** ما أعاده الزبون من شحنة جزء منها، لا شحنة أخرى أرسلها */
const sentBy = (merchantId: number, { from, to }: Days) =>
  and(
    eq(shipments.merchantId, merchantId),
    isNull(shipments.splitFromId),
    ...onDays(shipments.createdAt, from, to),
  );
const isReturn = sql`${shipments.direction} = 'return'`;

async function weeksOf(tx: Tx, merchantId: number, days: Days): Promise<MerchantActivity["weeks"]> {
  const ago = sql<number>`(${days.to}::date
    - (${shipments.createdAt} at time zone 'Asia/Baghdad')::date) / 7`;
  const found = await tx
    .select({ ago, sent: count(), returned: count(sql`case when ${isReturn} then 1 end`) })
    .from(shipments)
    .where(sentBy(merchantId, days))
    // بترتيبه: كل ذكر له يحمل اليوم وسيطاً آخر، فلا تعرفه القاعدة هو نفسه
    .groupBy(sql`1`);
  return Array.from({ length: ACTIVITY_WEEKS }, (_, index) => {
    const weeksAgo = ACTIVITY_WEEKS - 1 - index;
    const to = addDays(days.to, -7 * weeksAgo);
    const week = found.find((one) => one.ago === weeksAgo);
    return { from: addDays(to, -6), to, sent: week?.sent ?? 0, returned: week?.returned ?? 0 };
  });
}

/** السبب الأصلي ومعه تفصيله، كما يفتحها فلتر السبب في قائمة الشحنات */
async function reasonsOf(tx: Tx, merchantId: number, days: Days) {
  const main = alias(reasons, "main");
  const found = await tx
    .select({ id: main.id, label: main.label, count: count() })
    .from(shipments)
    .leftJoin(reasons, eq(reasons.id, shipments.reasonId))
    .leftJoin(main, eq(main.id, sql`coalesce(${reasons.parentId}, ${reasons.id})`))
    .where(and(sentBy(merchantId, days), isReturn))
    .groupBy(main.id, main.label)
    .orderBy(desc(count()));
  return found.map((row) => ({ ...row, label: row.label ?? "بلا سبب مسجل" }));
}

async function silentDays(tx: Tx, merchantId: number, today: string): Promise<number | null> {
  const [last] = await tx
    .select({ at: shipments.createdAt })
    .from(shipments)
    .where(eq(shipments.merchantId, merchantId))
    .orderBy(desc(shipments.createdAt))
    .limit(1);
  return last ? daysBetween(isoDayOf(last.at), today) : null;
}
