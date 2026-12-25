/** قراءة الشحنات: البحث والملف والهاتف والملصقات */

import {
  GOVERNORATES,
  isShipmentNumber,
  maskPhone,
  normalizeIraqiMobile,
  type Shipment,
  type ShipmentList,
  type shipmentListQuery,
  toLatinDigits,
} from "@dahab/shared";
import { and, asc, desc, eq, inArray, isNull, lt, or, type SQL, sql } from "drizzle-orm";
import type { z } from "zod";
import type { Db } from "../../db/client.ts";
import { areas, shipments } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { notFound } from "../../lib/errors.ts";
import { PAGE, pageOf } from "../../lib/page.ts";
import { branchIdsOfRegion, escapeLike, IS_LATE, shipmentsInScope } from "../../lib/scope.ts";
import { SUMMARY, toSummary, trackingUrl, viewShipment } from "./shipment-view.ts";

/**
 * كل طريق بحث له فهرسه، ونجمعها بـ union بدل or،
 * لأن or يدفع القاعدة أحياناً إلى المرور على ملايين الشحنات.
 */
function matching(q: string): SQL {
  const text = toLatinDigits(q);
  const compact = text.replace(/[\s-]/g, "");
  const phone = normalizeIraqiMobile(q);
  const paths = [sql`select id from shipments where reference = ${text}`];
  if (isShipmentNumber(compact)) {
    paths.push(sql`select id from shipments where number = ${compact}`);
  }
  if (phone) {
    paths.push(sql`(select id from shipments where recipient_phone = ${phone}
      order by id desc limit 500)`);
    paths.push(sql`(select id from shipments where recipient_phone2 = ${phone}
      order by id desc limit 500)`);
  }
  if (!/^\d+$/.test(compact) && text.length >= 2) {
    paths.push(sql`select recent.id
      from merchant_ids_named(${`%${escapeLike(text)}%`}) as m(id)
      cross join lateral (
        select s.id from shipments s where s.merchant_id = m.id order by s.id desc limit 500
      ) recent`);
  }
  return sql`(${sql.join(paths, sql` union `)})`;
}

export class ShipmentReader {
  readonly #db: Db;
  readonly #webOrigin: string;

  constructor(db: Db, webOrigin: string) {
    this.#db = db;
    this.#webOrigin = webOrigin;
  }

  list(actor: Actor, query: z.output<typeof shipmentListQuery>): Promise<ShipmentList> {
    return this.#db.asActor(actor, async (tx) => {
      const conditions: (SQL | undefined)[] = [shipmentsInScope(actor)];
      if (query.q) conditions.push(inArray(shipments.id, matching(query.q)));
      if (query.status) conditions.push(eq(shipments.status, query.status));
      if (query.direction) conditions.push(eq(shipments.direction, query.direction));
      if (query.merchantId) conditions.push(eq(shipments.merchantId, query.merchantId));
      if (query.needsArea) conditions.push(isNull(shipments.areaId));
      if (query.branchId) {
        conditions.push(
          or(
            eq(shipments.originBranchId, query.branchId),
            eq(shipments.destinationBranchId, query.branchId),
          ),
        );
      }
      if (query.atBranchId) conditions.push(eq(shipments.currentBranchId, query.atBranchId));
      if (query.regionId) {
        conditions.push(inArray(shipments.currentBranchId, branchIdsOfRegion(query.regionId)));
      }
      if (query.stationId) conditions.push(eq(shipments.stationId, query.stationId));
      if (query.courierId) conditions.push(eq(shipments.holderUserId, query.courierId));
      if (query.late) conditions.push(IS_LATE);
      if (query.cursor) conditions.push(lt(shipments.id, query.cursor));

      const rows = await tx
        .select({ id: shipments.id, ...SUMMARY })
        .from(shipments)
        .leftJoin(areas, eq(areas.id, shipments.areaId))
        .where(and(...conditions))
        .orderBy(desc(shipments.id))
        .limit(PAGE + 1);
      const page = pageOf(rows, (row) => row.id);
      return { ...page, items: page.items.map(({ id: _, ...row }) => toSummary(row)) };
    });
  }

  get(actor: Actor, number: string): Promise<Shipment> {
    return this.#db.asActor(actor, (tx) => viewShipment(tx, actor, number, this.#webOrigin));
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

  labels(actor: Actor, numbers: string[]) {
    return this.#db.asActor(actor, async (tx) => {
      const rows = await tx
        .select({
          row: shipments,
          areaName: areas.name,
          destinationCode: sql<string | null>`(select d.code from branch_directory d
            where d.id = "shipments"."destination_branch_id")`,
        })
        .from(shipments)
        .leftJoin(areas, eq(areas.id, shipments.areaId))
        .where(and(inArray(shipments.number, numbers), shipmentsInScope(actor)))
        .orderBy(asc(shipments.id));
      if (rows.length !== numbers.length) throw notFound("بعض الشحنات");
      return rows.map(({ row, areaName, destinationCode }) => ({
        number: row.number,
        merchantName: row.merchantName,
        reference: row.reference,
        recipientName: row.recipientName,
        phone: maskPhone(row.recipientPhone),
        governorate: GOVERNORATES[row.governorate],
        areaName,
        destinationCode,
        address: row.address,
        codAmount: row.codAmount,
        pieces: row.pieces,
        allowOpen: row.allowOpen,
        notes: row.notes,
        trackingUrl: trackingUrl(this.#webOrigin, row),
      }));
    });
  }
}
