/** أجر المندوب عن استلام الشحنات من التاجر: يُكتب مرة واحدة حين يؤكد التاجر العدد */
import { pickupPayLines } from "@dahab/shared";
import { and, eq, gt, sql } from "drizzle-orm";
import { elevated, onlyRow, type Tx } from "../../db/client.ts";
import { handovers } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { postEntry } from "../../lib/ledger.ts";
import { whoOwes } from "../courier-days/main-courier.ts";
import { pickupPayOf } from "./pay-levels.ts";

interface Pickup {
  handoverId: number;
  courier: Actor;
  branchId: number;
  /** ما انتقل إلى عهدته فعلاً */
  taken: number;
  at: Date;
}

/** يعيد ما استُحق ولمن، فيُحفظ في الكشف نفسه ولا يتغير بعده */
export async function payPickup(
  tx: Tx,
  { handoverId, courier, branchId, taken, at }: Pickup,
): Promise<{ courierPay: number; payCourierId: string | null }> {
  const payCourierId = await whoOwes(tx, courier.id);
  const courierPay = taken * (await pickupPayOf(tx, payCourierId, branchId));
  if (courierPay === 0) return { courierPay, payCourierId: null };
  await postEntry(tx, {
    ...{ kind: "pickup_pay", at, branchId, actor: courier, documentId: handoverId },
    lines: pickupPayLines(branchId, payCourierId, courierPay),
  });
  return { courierPay, payCourierId };
}

export const pickupPayAfter = async (tx: Tx, courierId: string, at: Date): Promise<number> =>
  onlyRow(
    await elevated(tx, () =>
      tx
        .select({ sum: sql<number>`coalesce(sum(${handovers.courierPay}), 0)`.mapWith(Number) })
        .from(handovers)
        .where(
          and(
            eq(handovers.payCourierId, courierId),
            gt(handovers.courierPay, 0),
            gt(handovers.endedAt, at),
          ),
        ),
    ),
  ).sum;
