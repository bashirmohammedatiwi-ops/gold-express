/** الإدخال المتتابع: الشحنة ومخزنها ومندوبها بضغطة واحدة، وعدد اليوم، والتراجع عما أُدخل خطأ */
import type { AssignQuestion, EntriesToday, quickEntryBody, Shipment } from "@dahab/shared";
import { isoDayOf } from "@dahab/shared";
import { and, desc, eq, gte, ne, notInArray, sql } from "drizzle-orm";
import type { z } from "zod";
import { type Db, onlyRow, type Tx } from "../../db/client.ts";
import { shipmentEntries, shipmentEvents, shipments } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { AppError } from "../../lib/errors.ts";
import { TODAY } from "../../lib/today.ts";
import { giveTo, targetFor } from "../dispatch/assign-picked.ts";
import { lockPlan } from "../dispatch/plan-rules.ts";
import type { OperationsService } from "../shipments/operations.service.ts";
import { claimRequest, completeRequest } from "../shipments/requests.ts";
import { lockShipment, type ShipmentRow } from "../shipments/shipment-row.ts";
import { viewShipment } from "../shipments/shipment-view.ts";
import type { ShipmentWriter } from "../shipments/shipment-writer.service.ts";

/** بيده. ما جاء من ملف أو من التاجر ليس له */
const enteredToday = (actor: Actor) =>
  and(
    eq(shipmentEntries.userId, actor.id),
    eq(shipmentEntries.source, "staff"),
    gte(shipmentEntries.at, TODAY),
  );

export class QuickEntry {
  readonly #db: Db;
  readonly #writer: ShipmentWriter;
  readonly #operations: OperationsService;

  constructor(db: Db, writer: ShipmentWriter, operations: OperationsService) {
    this.#db = db;
    this.#writer = writer;
    this.#operations = operations;
  }

  /** كلها أو لا شيء: وصل حُفظ ولم يدخل المخزن لا يعرف به من يكتب الذي بعده */
  save(
    actor: Actor,
    { isHere, courierId, accepted, ...input }: z.output<typeof quickEntryBody>,
    meta: RequestMeta,
  ): Promise<Shipment> {
    return this.#db.asActor(actor, async (tx) => {
      const { number, isNew } = await this.#writer.createIn(tx, actor, input);
      if (isNew && isHere) {
        const row = await lockShipment(tx, actor, number);
        const stored = await this.#operations.apply(tx, actor, row, { operation: "warehouse_in" });
        if (courierId !== null) await plan(tx, actor, stored, { courierId, accepted }, meta);
      }
      return viewShipment(tx, actor, number);
    });
  }

  today(actor: Actor): Promise<EntriesToday> {
    return this.#db.asActor(actor, async (tx) => {
      const mine = and(enteredToday(actor), ne(shipments.status, "cancelled"));
      const { count } = onlyRow(
        await tx
          .select({ count: sql<number>`count(*)::int` })
          .from(shipmentEntries)
          .innerJoin(shipments, eq(shipments.id, shipmentEntries.shipmentId))
          .where(mine),
      );
      const [last] = await tx
        .select({ number: shipments.number, reference: shipments.reference })
        .from(shipmentEntries)
        .innerJoin(shipments, eq(shipments.id, shipmentEntries.shipmentId))
        .where(mine)
        .orderBy(desc(shipments.id))
        .limit(1);
      return { count, last: last ?? null };
    });
  }

  /** لا يحتاج صلاحية الإلغاء: ما كتبه بيده اليوم ولم يلمسه أحد خطأ كتابة لا إلغاء شحنة */
  undo(actor: Actor, number: string, requestId: string): Promise<void> {
    return this.#db.asActor(actor, async (tx) => {
      const claim = { id: requestId, operation: "cancel" as const, number };
      if (await claimRequest(tx, { actorId: actor.id }, claim)) return;
      const row = await lockShipment(tx, actor, number);
      await assertHis(tx, actor, row);
      await assertUntouched(tx, row);
      await this.#operations.takeEntryBack(tx, actor, row);
      await completeRequest(tx, requestId, row.id);
    });
  }
}

async function plan(
  tx: Tx,
  actor: Actor,
  row: ShipmentRow,
  { courierId, accepted }: { courierId: string; accepted: readonly AssignQuestion[] },
  meta: RequestMeta,
): Promise<void> {
  const target = await targetFor(tx, actor, courierId, isoDayOf(new Date()));
  await lockPlan(tx, target.branchId);
  await giveTo(tx, actor, target, { row, accepted }, meta);
}

async function assertHis(tx: Tx, actor: Actor, row: ShipmentRow): Promise<void> {
  const isHis = eq(shipmentEntries.shipmentId, row.id);
  if ((await tx.$count(shipmentEntries, and(enteredToday(actor), isHis))) > 0) return;
  throw new AppError(409, "not_yours", "تتراجع عما أدخلته أنت اليوم وحده");
}

/** ما بعد الإدخال عمل غيره عليها، فلا يُمحى بضغطة */
async function assertUntouched(tx: Tx, row: ShipmentRow): Promise<void> {
  const isAsEntered = row.status === "new" || row.status === "at_warehouse";
  const others = and(
    eq(shipmentEvents.shipmentId, row.id),
    notInArray(shipmentEvents.type, ["create", "warehouse_in"]),
  );
  if (isAsEntered && (await tx.$count(shipmentEvents, others)) === 0) return;
  throw new AppError(409, "changed_since", "تغيرت بعد أن أدخلتها، فافتحها وصححها من صفحتها");
}
