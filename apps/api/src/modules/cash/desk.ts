/** قائمة مندوبي اليوم أمام المحاسب. لا يظهر فيها مبلغ قبل عدّه */
import { DESK_STATES, type DeskRow, isoDayOf } from "@dahab/shared";
import { and, desc, eq, gte, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import { type Db, elevated, type Tx } from "../../db/client.ts";
import { cashClosings, courierSetups, merchantDues, users } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { type CourierAtWork, couriersOfBranch } from "../courier-days/held.ts";
import { type StillOut, teamStillOut } from "../courier-days/main-courier.ts";
import { branchName } from "../organization/branches.service.ts";
import { type ClosingRecord, expectedOf } from "./closing-view.ts";

/** يوم المندوب مفتوح، أو عليه نقد لم يُعدّ، أو عُدّ اليوم. غيرهم لا يهمون المحاسب */
export const cashDesk = (db: Db, actor: Actor, branchId: number): Promise<DeskRow[]> =>
  db.asActor(actor, async (tx) => {
    await branchName(tx, branchId);
    return deskOf(tx, branchId);
  });

export async function deskOf(tx: Tx, branchId: number): Promise<DeskRow[]> {
  const couriers = await couriersOfBranch(tx, branchId);
  const closings = new Map((await latestClosings(tx, branchId)).map((row) => [row.courierId, row]));
  const waiting = await withCash(tx, branchId);
  const out = await teamStillOut(
    tx,
    and(isNotNull(courierSetups.mainCourierId), eq(users.branchId, branchId)),
  );
  const byMain = Map.groupBy(out, (member) => member.mainId);
  const rows = couriers.flatMap((courier) => {
    const closing = closings.get(courier.id);
    const member = byMain.get(courier.id)?.[0];
    const row = rowOf(courier, closing, { hasCash: waiting.has(courier.id), member });
    return row ? [row] : [];
  });
  return rows.toSorted((a, b) => DESK_STATES.indexOf(a.state) - DESK_STATES.indexOf(b.state));
}

function rowOf(
  courier: CourierAtWork,
  closing: ClosingRecord | undefined,
  { hasCash, member }: { hasCash: boolean; member: StillOut | undefined },
): DeskRow | null {
  const row = {
    courierId: courier.id,
    courierName: courier.fullName,
    mainName: courier.main?.name ?? null,
    waitsFor: null,
    closingId: null,
    closedAt: null,
    counted: null,
    difference: null,
  };
  if (closing && !closing.closedAt) return { ...row, state: "counted", closingId: closing.id };
  if (courier.day && !courier.day.closedAt) return { ...row, state: "out" };
  if (member) {
    const { courierId, courierName } = member;
    return { ...row, state: "out", waitsFor: { courierId, courierName } };
  }
  if (hasCash) return { ...row, state: "waiting" };
  if (!closing?.closedAt || closing.counted === null) return null;
  return {
    ...row,
    state: "closed",
    closingId: closing.id,
    closedAt: closing.closedAt.toISOString(),
    counted: closing.counted,
    difference: closing.counted - expectedOf(closing),
  };
}

const latestClosings = (tx: Tx, branchId: number): Promise<ClosingRecord[]> =>
  tx
    .selectDistinctOn([cashClosings.courierId])
    .from(cashClosings)
    .where(
      and(
        eq(cashClosings.branchId, branchId),
        or(
          isNull(cashClosings.closedAt),
          gte(
            sql`(${cashClosings.closedAt} at time zone 'Asia/Baghdad')::date`,
            isoDayOf(new Date()),
          ),
        ),
      ),
    )
    .orderBy(cashClosings.courierId, desc(cashClosings.id));

/** من عليه نقد شحنات لم يُعدّ بعد */
async function withCash(tx: Tx, branchId: number): Promise<Set<string | null>> {
  const rows = await elevated(tx, () =>
    tx
      .selectDistinct({ courierId: merchantDues.courierId })
      .from(merchantDues)
      .where(
        and(
          isNull(merchantDues.cashAt),
          isNull(merchantDues.voidAt),
          inArray(
            merchantDues.courierId,
            tx.select({ id: users.id }).from(users).where(eq(users.branchId, branchId)),
          ),
        ),
      ),
  );
  return new Set(rows.map(({ courierId }) => courierId));
}
