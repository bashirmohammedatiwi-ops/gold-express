/** الإدخال المتتابع: الشحنة ومخزنها ومندوبها بضغطة واحدة، وعدد اليوم، والتراجع عما أُدخل خطأ */
import type {
  AssignQuestion,
  EntriesToday,
  quickEntryBody,
  ReceiptLookup,
  receiptLookupQuery,
  Shipment,
} from "@dahab/shared";
import { isoDayOf } from "@dahab/shared";
import { and, eq, gte, ne, notInArray, sql } from "drizzle-orm";
import type { z } from "zod";
import type { Db, Tx } from "../../db/client.ts";
import { shipmentEntries, shipmentEvents, shipments } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { AppError } from "../../lib/errors.ts";
import { shipmentsInScope } from "../../lib/scope.ts";
import { TODAY } from "../../lib/today.ts";
import { giveTo, targetFor } from "../dispatch/assign-picked.ts";
import { lockPlan } from "../dispatch/plan-rules.ts";
import type { OperationsService } from "../shipments/operations.service.ts";
import { siblingsOf } from "../shipments/order-parcels.ts";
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
    {
      isHere,
      courierId,
      accepted,
      expectedOriginBranchId,
      ...input
    }: z.output<typeof quickEntryBody>,
    meta: RequestMeta,
  ): Promise<Shipment> {
    return this.#db.asActor(actor, async (tx) => {
      const { number, isNew } = await this.#writer.createIn(
        tx,
        actor,
        input,
        expectedOriginBranchId,
      );
      if (isNew && isHere) {
        for (const row of await orderOf(tx, actor, number)) {
          const operation = { operation: "warehouse_in" } as const;
          const stored = await this.#operations.apply(tx, actor, row, operation);
          if (courierId !== null) await plan(tx, actor, stored, { courierId, accepted }, meta);
        }
      }
      return viewShipment(tx, actor, number);
    });
  }

  /** يكفي أول طرد مرئي. يحجز الإلغاء العادي المرجع ويحرّره التراجع عن الإدخال. */
  receipt(
    actor: Actor,
    { merchantId, storeId, reference }: z.output<typeof receiptLookupQuery>,
  ): Promise<ReceiptLookup> {
    return this.#db.asActor(actor, async (tx) => {
      const [first] = await tx
        .select({ number: shipments.number })
        .from(shipments)
        .where(
          and(
            shipmentsInScope(actor),
            eq(shipments.merchantId, merchantId),
            sql`coalesce(${shipments.storeId}, 0) = ${storeId ?? 0}`,
            eq(shipments.reference, reference),
          ),
        )
        .orderBy(sql`coalesce(${shipments.parcelNo}, 1)`)
        .limit(1);
      return first ?? { number: null };
    });
  }

  today(actor: Actor): Promise<EntriesToday> {
    return this.#db.asActor(actor, async (tx) => {
      const mine = and(enteredToday(actor), ne(shipments.status, "cancelled"));
      // الأكبر هو الأخير بترتيب الإدخال نفسه. نحسبهما من لقطة واحدة ونقرأ تفاصيله وحده.
      const summary = tx
        .select({
          count: sql<number>`count(*)::int`.as("entry_count"),
          lastId: sql<number | null>`max(${shipments.id})`.as("last_id"),
        })
        .from(shipmentEntries)
        .innerJoin(shipments, eq(shipments.id, shipmentEntries.shipmentId))
        .where(mine)
        .as("my_entries");
      const [last] = await tx
        .select({ count: summary.count, row: shipments })
        .from(summary)
        .innerJoin(shipments, eq(shipments.id, summary.lastId));
      if (!last) return { count: 0, last: null };
      return { count: last.count, last: await entryOf(tx, last.row) };
    });
  }

  /**
   * لا يحتاج صلاحية الإلغاء: ما كتبه بيده اليوم ولم يلمسه أحد خطأ كتابة لا إلغاء شحنة. وطرود الطلب
   * كُتبت بضغطة واحدة، فيتراجع عنها كلها أو يبقى كل شيء.
   */
  undo(actor: Actor, number: string, requestId: string): Promise<void> {
    return this.#db.asActor(actor, async (tx) => {
      const claim = { id: requestId, operation: "cancel" as const, number };
      if (await claimRequest(tx, { actorId: actor.id }, claim)) return;
      const [asked, ...others] = await orderOf(tx, actor, number);
      if (!asked) throw new Error("an order has no parcels");
      const parcels = [asked, ...others];
      for (const row of parcels) {
        await assertHis(tx, actor, row);
        await assertUntouched(tx, row);
      }
      // صاحب الأجرة آخرها، فلا تنتقل إلى طرد يذهب بعده
      parcels.sort((a, b) => (a.fee ?? 0) - (b.fee ?? 0));
      for (const row of parcels) await this.#operations.takeEntryBack(tx, actor, row);
      await completeRequest(tx, requestId, asked.id);
    });
  }
}

/** الطرد وبقية طلبه، مقفلة كلها */
async function orderOf(tx: Tx, actor: Actor, number: string): Promise<ShipmentRow[]> {
  const row = await lockShipment(tx, actor, number);
  const rows = [row];
  for (const other of await siblingsOf(tx, row))
    rows.push(await lockShipment(tx, actor, other.number));
  return rows;
}

/** ما يعود إليه: رقم أول طرد، وملصق كل طرد لم يُلغَ */
async function entryOf(tx: Tx, row: ShipmentRow): Promise<NonNullable<EntriesToday["last"]>> {
  const others = (await siblingsOf(tx, row)).filter(({ status }) => status !== "cancelled");
  const [first = row, ...more] = [...others, row].sort((a, b) => a.id - b.id);
  return {
    number: first.number,
    reference: first.reference,
    numbers: [first, ...more].map(({ number }) => number),
  };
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
