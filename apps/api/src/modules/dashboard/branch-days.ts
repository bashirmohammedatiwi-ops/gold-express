/** أرقام كل فرع في كل يوم. تُحدَّث مع كل حدث، فلا تُجمع الشحنات عند فتح الصفحة */
import { isoDayOf } from "@dahab/shared";
import { sql } from "drizzle-orm";
import type { Tx } from "../../db/client.ts";
import type { ShipmentHappening } from "../../lib/events.ts";

interface DayChange {
  created?: number;
  out?: number;
  delivered?: number;
  deliveredOfOut?: number;
  forced?: number;
  failed?: number;
  returned?: number;
  collected?: number;
  fees?: number;
}

/** المندوب لنتيجة زيارته وحدها، فتُجمع زيارات مندوبي الفرع إلى رقمه نفسه */
async function bump(
  tx: Tx,
  at: Date,
  branchId: number,
  n: DayChange,
  courierId: string | null = null,
): Promise<void> {
  await tx.execute(sql`select bump_branch_day(${at.toISOString()}::timestamptz, ${branchId}::int,
    ${n.created ?? 0}::int, ${n.out ?? 0}::int, ${n.delivered ?? 0}::int,
    ${n.deliveredOfOut ?? 0}::int, ${n.forced ?? 0}::int, ${n.failed ?? 0}::int,
    ${n.returned ?? 0}::int, ${n.collected ?? 0}::bigint, ${n.fees ?? 0}::bigint)`);
  if (courierId === null) return;
  await tx.execute(sql`select bump_courier_visit(${at.toISOString()}::timestamptz,
    ${courierId}::uuid, ${branchId}::int, ${n.delivered ?? 0}::int, ${n.failed ?? 0}::int)`);
}

const known = (at: Date | null): Date => {
  if (at === null) throw new Error("shipment is out for delivery but was never on a list");
  return at;
};

/** يُحتسب النجاح على يوم الخروج، والنقد على يوم التسليم. نحدّث الصف مرة واحدة إذا اتفق اليومان. */
async function countDelivery(
  tx: Tx,
  row: NonNullable<ShipmentHappening["before"]>,
  at: Date,
  courier: string | null,
  forced: boolean,
  delta: 1 | -1,
) {
  const listed = known(row.listedAt);
  const sameDay = isoDayOf(listed) === isoDayOf(at);
  const branch = row.currentBranchId;
  if (!sameDay) await bump(tx, listed, branch, { deliveredOfOut: delta });
  return bump(
    tx,
    at,
    branch,
    {
      deliveredOfOut: sameDay ? delta : 0,
      delivered: delta,
      forced: forced ? delta : 0,
      collected: delta * row.codAmount,
      fees: delta * (row.fee ?? 0),
    },
    courier,
  );
}

/** ما دخل قوائم المندوبين بلا عملية، كشحنات فرع نُقل وهي معهم. السالب رجوع عن ذلك */
export const countListed = (tx: Tx, at: Date, branchId: number, n: number): Promise<void> =>
  bump(tx, at, branchId, { out: n });

/** كل دخول إلى قائمة المندوب محاولة واحدة لها نتيجة واحدة. آخر نتيجة تغلب ما سبقها، ولو سُجلت في يوم آخر */
export async function countShipment(tx: Tx, happening: ShipmentHappening): Promise<void> {
  const { type, at, before, after } = happening;
  if (before === null) return bump(tx, at, after.originBranchId, { created: 1 });
  const branch = before.currentBranchId;
  // ما عند شركة توصيل لا يُحسب على من خرج بها قبلها
  const courier = before.carrierId === null ? before.courierId : null;
  switch (type) {
    case "go_out":
    case "give_to_carrier":
    case "start_visit":
      return bump(tx, at, branch, { out: 1 });
    case "hand_over":
      // أخذها مندوب آخر في يوم بعد يومها، فتسليمها يُحسب من هذا اليوم. بلا خروجها فيه تزيد نسبته على 100%
      if (before.listedAt && after.listedAt && isoDayOf(before.listedAt) < isoDayOf(after.listedAt))
        await bump(tx, after.listedAt, branch, { out: 1 });
      return;
    case "fail_attempt":
    case "postpone":
      if (before.attemptFailedAt === null) await bump(tx, at, branch, { failed: 1 }, courier);
      return;
    case "deliver":
    case "force_deliver":
      if (before.attemptFailedAt) {
        await bump(tx, before.attemptFailedAt, branch, { failed: -1 }, courier);
      }
      return countDelivery(tx, before, at, courier, type === "force_deliver", 1);
    case "correct_delivery":
    case "cancel_delivery":
      // يُطرح من يوم التسليم نفسه، فلا يظهر رقم سالب في يوم التصحيح
      return countDelivery(tx, before, before.statusChangedAt, courier, before.wasForced, -1);
    case "take_back":
      return bump(tx, before.statusChangedAt, branch, {
        collected: after.codAmount - before.codAmount,
      });
    case "return_to_merchant":
      return bump(tx, at, branch, { returned: 1 });
    default:
      return;
  }
}
