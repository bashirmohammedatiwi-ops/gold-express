/**
 * مندوب لم يرجع: تُفتح قضية باسمه فلا يوقف إقفال الفرع، ويبقى نقده بذمته وشحناته بعهدته.
 * وبعد المدة المحددة يُقفل حسابه إدارياً: يصير ما عليه نقصاً باسمه، ولا ينتظره التجار.
 */
import { and, eq, isNull, sql } from "drizzle-orm";
import { type Db, elevated, onlyRow, type Tx } from "../../db/client.ts";
import { cases, merchantDues } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { AppError } from "../../lib/errors.ts";
import { closeAbsence, isAbsenceOf } from "../cases/cash-cases.ts";
import { lockCourier } from "../courier-days/held.ts";
import { endClosing, openClosing, startAbsentClosing } from "./closing-steps.ts";
import { countsOf } from "./closing-view.ts";

export const reportAbsent = (
  db: Db,
  actor: Actor,
  courierId: string,
  note: string,
  meta: RequestMeta,
): Promise<void> =>
  db.asActor(actor, async (tx) => {
    const courier = await lockCourier(tx, courierId);
    const { branchId, fullName } = courier;
    const cash = await cashOn(tx, courierId);
    const isOut = courier.day !== null && courier.day.closedAt === null;
    if (cash === 0 && !isOut) {
      throw new AppError(409, "nothing_open", "يومه مقفل ولا نقد عليه");
    }
    const [open] = await tx.select({ id: cases.id }).from(cases).where(isAbsenceOf(courierId));
    if (open) throw new AppError(409, "already_reported", "سُجل انقطاعه");
    await elevated(tx, () =>
      tx.insert(cases).values({
        kind: "courier_absent",
        branchId,
        heldById: courierId,
        heldByName: fullName,
        value: cash,
        note,
        openedBy: actor.id,
        openedByName: actor.fullName,
      }),
    );
    await writeAudit(tx, meta, {
      actor,
      action: "cash.courier_absent",
      entity: { id: courierId, label: fullName },
      branchId,
      // المبلغ في القضية، ويظهر بعد أن يُعدّ نقده
      after: { note },
    });
  });

export async function settleAbsent(
  tx: Tx,
  actor: Actor,
  courierId: string,
  note: string,
  meta: RequestMeta,
): Promise<void> {
  const courier = await lockCourier(tx, courierId);
  await closeAbsence(tx, actor, courierId, "settled", note);
  const started = await openClosing(tx, courierId);
  if (!started && (await cashOn(tx, courierId)) === 0) return;
  const closing = started ?? (await startAbsentClosing(tx, actor, courier));
  // إذا عُدّ نقده ثم اختفى يُعتمد ما عُدّ
  const counted = (await countsOf(tx, closing.id)).at(-1)?.total ?? 0;
  await endClosing(tx, actor, closing, { counted, witness: null, note }, meta);
}

const cashOn = (tx: Tx, courierId: string): Promise<number> =>
  elevated(tx, async () => {
    const { cash } = onlyRow(
      await tx
        .select({ cash: sql<number>`coalesce(sum(${merchantDues.cash}), 0)`.mapWith(Number) })
        .from(merchantDues)
        .where(
          and(
            eq(merchantDues.courierId, courierId),
            isNull(merchantDues.cashAt),
            isNull(merchantDues.voidAt),
          ),
        ),
    );
    return cash;
  });
