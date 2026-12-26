/** ما يفعله الوقت في التغييرات: يوم المندوب بدأ فتبدأ مهلته، ومهلة انتهت فيعرف بها من يتصل به */
import { and, asc, eq, gt, isNull, lt, type SQL, sql } from "drizzle-orm";
import type { Db, Tx } from "../../db/client.ts";
import { onlyRow } from "../../db/client.ts";
import { courierDays, shipmentChanges, shipments } from "../../db/schema/index.ts";
import { allOf, BATCH, drain } from "../../lib/in-turn.ts";
import { SHIPMENT_LOCK, type ShipmentRow } from "../shipments/shipment-row.ts";
import { type ChangeRow, custodyOf, saveChange, tellSupport } from "./change-file.ts";

/** ما له سبب نبحث عن شحنته، ولا مهلة حتى تظهر */
const WAITING = and(
  eq(shipmentChanges.status, "waiting"),
  isNull(shipmentChanges.lateAt),
  isNull(shipmentChanges.trouble),
);
const DAY_STARTED = and(
  WAITING,
  eq(shipmentChanges.place, "courier"),
  isNull(shipmentChanges.dueAt),
  sql`exists (select 1 from ${courierDays} where ${courierDays.courierId} = ${shipmentChanges.holderId}
    and ${courierDays.closedAt} is null and ${courierDays.acceptedAt} is not null)`,
);
const LATE = and(WAITING, lt(shipmentChanges.dueAt, sql`now()`));

export async function changeClock(db: Db): Promise<void> {
  await allOf(
    () => each(db, DAY_STARTED, startDeadline),
    () => each(db, LATE, reportLate),
  );
}

async function startDeadline(tx: Tx, row: ShipmentRow, { id }: ChangeRow): Promise<void> {
  await saveChange(tx, id, await custodyOf(tx, row));
}

async function reportLate(tx: Tx, row: ShipmentRow, change: ChangeRow): Promise<void> {
  await saveChange(tx, change.id, { lateAt: new Date() });
  // المخزن يراه مديره في تنبيهات الفرع، والملاحظة لا تستحق مكالمة
  if (change.place !== "courier" || change.kind === "note") return;
  const why = `لم يؤكده المندوب ${row.holderName ?? ""}. اتصل به وسجّل جوابه`;
  await tellSupport(tx, row, change, { why, actor: null });
}

function each(
  db: Db,
  where: SQL | undefined,
  act: (tx: Tx, row: ShipmentRow, change: ChangeRow) => Promise<void>,
): Promise<void> {
  const page = (after: number) =>
    db.asSystem((tx) =>
      tx
        .select({ id: shipmentChanges.id, shipmentId: shipmentChanges.shipmentId })
        .from(shipmentChanges)
        .where(and(where, gt(shipmentChanges.id, after)))
        .orderBy(asc(shipmentChanges.id))
        .limit(BATCH),
    );
  return drain(page, ({ id, shipmentId }) =>
    db.asSystem(async (tx) => {
      const row = onlyRow(
        await tx.select().from(shipments).where(eq(shipments.id, shipmentId)).for(SHIPMENT_LOCK),
      );
      const [change] = await tx
        .select()
        .from(shipmentChanges)
        .where(and(eq(shipmentChanges.id, id), where))
        .for("update");
      if (change) await act(tx, row, change);
    }),
  );
}
