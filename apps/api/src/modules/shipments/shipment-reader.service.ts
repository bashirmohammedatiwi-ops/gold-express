/** قراءة الشحنات: البحث والملف والهاتف */
import {
  COUNTED_SHIPMENTS,
  type Shipment,
  type ShipmentFilters,
  type ShipmentList,
  type ShipmentSelection,
  type ShipmentTotals,
  type shipmentListQuery,
} from "@dahab/shared";
import { and, desc, eq, inArray, lt, type SQL, sql } from "drizzle-orm";
import type { z } from "zod";
import type { Db, Tx } from "../../db/client.ts";
import { areas, shipments } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { notFound } from "../../lib/errors.ts";
import { countsCash, visibleAmount } from "../../lib/hidden-cash.ts";
import { PAGE, pageOf } from "../../lib/page.ts";
import { shipmentsInScope } from "../../lib/scope.ts";
import { listedRows } from "./listed-rows.ts";
import { numbersOfDays, wanted } from "./shipment-filters.ts";
import { readMoves } from "./shipment-moves.ts";
import {
  enoughAt,
  isBroad,
  latestAt,
  matching,
  pathOf,
  placesOf,
  someAt,
} from "./shipment-paths.ts";
import { summaryFor, toSummary, viewShipment } from "./shipment-view.ts";

export class ShipmentReader {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  list(
    actor: Actor,
    query: z.output<typeof shipmentListQuery>,
    size = PAGE,
  ): Promise<ShipmentList> {
    return this.#db.asActor(actor, async (tx) => {
      const rows = await tx
        .select({ id: shipments.id, ...summaryFor(actor) })
        .from(shipments)
        .leftJoin(areas, eq(areas.id, shipments.areaId))
        .where(await found(tx, actor, query, size + 1))
        .orderBy(desc(shipments.id))
        .limit(size + 1);
      const page = pageOf(rows, (row) => row.id, size);
      const items = page.items.map(({ id, ...row }) => ({ id, ...toSummary(actor, row) }));
      return { ...page, items: await listedRows(tx, items) };
    });
  }

  /** الأرقام محدودة ولها فهرس فريد. نطابق شروط القائمة على الأرقام نفسها لا على أحدث صفحة. */
  selection(
    actor: Actor,
    { q, ...filters }: ShipmentFilters,
    numbers: readonly string[],
  ): Promise<ShipmentSelection> {
    return this.#db.asActor(actor, async (tx) => {
      const requested = [...new Set(numbers)];
      const where = and(
        inArray(shipments.number, requested),
        shipmentsInScope(actor),
        ...wanted(actor, filters),
      );
      const ids = q ? matching(actor, q, { depth: requested.length, where }) : undefined;
      const rows = await tx
        .select({ number: shipments.number })
        .from(shipments)
        .where(and(where, ids && sql`${shipments.id} = any (array${ids})`));
      const visible = new Set(rows.map((row) => row.number));
      return { numbers: requested.filter((number) => visible.has(number)) };
    });
  }

  totals(actor: Actor, query: ShipmentFilters): Promise<ShipmentTotals> {
    return this.#db.asActor(actor, async (tx) => {
      const most = COUNTED_SHIPMENTS + 1;
      const listed = tx
        .select({ amount: visibleAmount(actor).as("amount") })
        .from(shipments)
        .where(await found(tx, actor, query, most, countsCash(actor) ? someAt : enoughAt))
        .orderBy(desc(shipments.id))
        .limit(most)
        .as("listed");
      const [row] = await tx
        .select({
          count: sql<number>`count(*)`.mapWith(Number),
          amount: sql<number>`coalesce(sum(${listed.amount}), 0)`.mapWith(Number),
          hidden: sql<number>`count(*) filter (where ${listed.amount} is null)`.mapWith(Number),
        })
        .from(listed);
      if (!row) throw new Error("count returned nothing");
      const isMore = row.count === most;
      return {
        ...{ count: isMore ? COUNTED_SHIPMENTS : row.count, isMore },
        ...{ amount: isMore ? null : row.amount, hidden: row.hidden },
      };
    });
  }

  moves(actor: Actor, numbers: readonly string[], most: number) {
    return this.#db.asActor(actor, (tx) => readMoves(tx, actor, numbers, most));
  }

  get(actor: Actor, number: string): Promise<Shipment> {
    return this.#db.asActor(actor, (tx) => viewShipment(tx, actor, number));
  }

  /** كل كشف لرقم الزبون يُسجل باسم صاحبه */
  revealPhones(actor: Actor, number: string, meta: RequestMeta) {
    return this.#db.asActor(actor, async (tx) => {
      const [row] = await tx
        .select()
        .from(shipments)
        .where(and(eq(shipments.number, number), shipmentsInScope(actor)));
      if (!row) throw notFound("الشحنة");
      await writeAudit(tx, meta, {
        actor,
        action: "shipment.phone_revealed",
        entity: { id: row.number, label: row.number },
        branchId: actor.branchId ?? row.currentBranchId,
      });
      return { phone: row.recipientPhone, phone2: row.recipientPhone2 };
    });
  }
}

/** شرط القائمة: ما يراه السائل، وما اختاره، والطريق إلى أول عدد منها */
async function found(
  tx: Tx,
  actor: Actor,
  { q, cursor, ...filters }: z.output<typeof shipmentListQuery>,
  depth: number,
  at: typeof latestAt | typeof someAt = latestAt,
): Promise<SQL | undefined> {
  const path = q ? undefined : pathOf(actor, filters);
  const where = and(
    shipmentsInScope(actor),
    ...wanted(actor, filters, path?.left),
    ...(await numbersOfDays(tx, filters)),
    cursor === undefined ? undefined : lt(shipments.id, cursor),
  );
  const places = isBroad(filters) ? placesOf(actor, filters) : [];
  const ids = q
    ? matching(actor, q, { depth, where })
    : path
      ? path.latest(where, depth)
      : at(places, where, depth);
  // مصفوفة لا in: القاعدة لا تعرف كم رقماً سيأتي، فتمر أحياناً على كل الشحنات بدل أن تفتح هذه وحدها
  return and(where, ids && sql`${shipments.id} = any (array${ids})`);
}
