/** قراءة الشحنات: البحث والملف والهاتف */
import type { Shipment, ShipmentList, shipmentListQuery } from "@dahab/shared";
import { and, desc, eq, inArray, lt } from "drizzle-orm";
import type { z } from "zod";
import type { Db } from "../../db/client.ts";
import { areas, shipments } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { notFound } from "../../lib/errors.ts";
import { PAGE, pageOf } from "../../lib/page.ts";
import { shipmentsInScope } from "../../lib/scope.ts";
import { FILTERED_DEPTH, isBroad, latestAt, matching, placesOf, wanted } from "./shipment-paths.ts";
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
      const { q, cursor, ...filters } = query;
      const conditions = [shipmentsInScope(actor), ...wanted(filters)];
      if (cursor) conditions.push(lt(shipments.id, cursor));
      const where = and(...conditions);
      const isFiltered = Object.values(filters).some((value) => value !== undefined);
      const depth = q && isFiltered ? Math.max(FILTERED_DEPTH, size + 1) : size + 1;
      const slice = { depth, before: cursor };
      const places = isBroad(filters) ? placesOf(actor, filters) : [];
      const ids = q ? matching(actor, q, slice) : latestAt(places, where, slice);

      const rows = await tx
        .select({ id: shipments.id, ...summaryFor(actor) })
        .from(shipments)
        .leftJoin(areas, eq(areas.id, shipments.areaId))
        .where(and(where, ids && inArray(shipments.id, ids)))
        .orderBy(desc(shipments.id))
        .limit(size + 1);
      const page = pageOf(rows, (row) => row.id, size);
      return { ...page, items: page.items.map(({ id: _, ...row }) => toSummary(actor, row)) };
    });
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
