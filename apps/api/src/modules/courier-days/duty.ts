/** هل المندوب في عمله الآن، وما الذي يربطه بفرعه */
import { and, desc, eq, isNotNull, isNull, sql } from "drizzle-orm";
import type { Tx } from "../../db/client.ts";
import { courierDays, shipments } from "../../db/schema/index.ts";
import { AppError } from "../../lib/errors.ts";

/** قفل واحد لكل ما يغير يوم المندوب أو ما بعهدته. يُؤخذ بعد قفل الشحنات، لا قبله */
export const holdCourier = (tx: Tx, courierId: string) =>
  tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${courierId}, 0))`);

const isOpenDayOf = (courierId: string) =>
  and(eq(courierDays.courierId, courierId), isNull(courierDays.closedAt));

/** وافق على قائمته ولم يُقفل يومه */
export async function isAtWork(tx: Tx, courierId: string): Promise<boolean> {
  const [day] = await tx
    .select({ id: courierDays.id })
    .from(courierDays)
    .where(and(isOpenDayOf(courierId), isNotNull(courierDays.acceptedAt)));
  return day !== undefined;
}

/** أُقفل يومه بعد هذا التسليم، فثبتت نتيجته. ما سُلّم بعد آخر إقفال ينتظر الإقفال التالي */
export async function isDaySettled(tx: Tx, courierId: string, deliveredAt: Date): Promise<boolean> {
  const [last] = await tx
    .select({ closedAt: courierDays.closedAt })
    .from(courierDays)
    .where(and(eq(courierDays.courierId, courierId), isNotNull(courierDays.closedAt)))
    .orderBy(desc(courierDays.closedAt))
    .limit(1);
  return last?.closedAt ? last.closedAt >= deliveredAt : false;
}

export async function assertDayNotSettled(tx: Tx, courierId: string, deliveredAt: Date) {
  if (await isDaySettled(tx, courierId, deliveredAt)) {
    throw new AppError(409, "day_closed", "أُقفل يوم المندوب بعد هذا التسليم، فلا يُصحح من هنا");
  }
}

/** لا يترك فرعه أو عمله وبعهدته شيء، وإلا لم يستطع أحد إقفال يومه */
export async function assertHoldsNothing(tx: Tx, courierId: string): Promise<void> {
  await holdCourier(tx, courierId);
  const held = await tx.$count(shipments, eq(shipments.holderUserId, courierId));
  if (held > 0) {
    throw new AppError(409, "holds_shipments", `بعهدته ${held} شحنة. تُعاد أو تُنقل إلى غيره أولاً`);
  }
  if ((await tx.$count(courierDays, isOpenDayOf(courierId))) > 0) {
    throw new AppError(409, "day_open", "يومه مفتوح. أقفله أولاً");
  }
}
