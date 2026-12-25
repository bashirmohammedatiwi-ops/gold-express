/** قراءة الشحنات: البحث والملف والهاتف والملصقات */
import {
  FINAL_STATUSES,
  GOVERNORATES,
  isShipmentNumber,
  maskPhone,
  normalizeIraqiMobile,
  type Shipment,
  type ShipmentList,
  type shipmentListQuery,
  toLatinDigits,
} from "@dahab/shared";
import { and, asc, desc, eq, inArray, isNotNull, isNull, lt, or, type SQL, sql } from "drizzle-orm";
import type { z } from "zod";
import type { Db } from "../../db/client.ts";
import { areas, shipments } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { AppError, notFound } from "../../lib/errors.ts";
import { PAGE, pageOf } from "../../lib/page.ts";
import {
  branchIdsOfRegion,
  escapeLike,
  IS_LATE,
  IS_OPEN,
  shipmentsInScope,
} from "../../lib/scope.ts";
import { summaryFor, toSummary, viewShipment } from "./shipment-view.ts";

/** مع فلتر آخر قد تسقط أحدث الشحنات، فنأخذ من كل طريق أكثر مما يُعرض */
const FILTERED_DEPTH = 500;

/** كم نأخذ من كل طريق بحث، وقبل أي شحنة */
interface Slice {
  depth: number;
  before: number | undefined;
}
const latestFirst = ({ depth, before }: Slice, id: SQL) => ({
  where: before === undefined ? sql`true` : sql`${id} < ${before}`,
  end: sql`order by ${id} desc limit ${depth}`,
});

/**
 * كل طريق بحث له فهرسه، ونجمعها بـ union بدل or،
 * لأن or يدفع القاعدة أحياناً إلى المرور على ملايين الشحنات.
 */
function matching(actor: Actor, q: string, slice: Slice): SQL {
  const text = toLatinDigits(q);
  const compact = text.replace(/[\s-]/g, "");
  const phone = normalizeIraqiMobile(q);
  const paths = [sql`select id from shipments where reference = ${text}`];
  if (isShipmentNumber(compact)) {
    paths.push(sql`select id from shipments where number = ${compact}`);
  }
  if (phone) {
    const { where, end } = latestFirst(slice, sql`id`);
    for (const column of [sql`recipient_phone`, sql`recipient_phone2`]) {
      paths.push(sql`(select id from shipments where ${column} = ${phone} and ${where} ${end})`);
    }
  }
  if (!/^\d+$/.test(compact) && text.length >= 2) {
    paths.push(...ofMerchantNamed(actor, `%${escapeLike(text)}%`, slice));
  }
  return sql`(${sql.join(paths, sql` union `)})`;
}

/**
 * آخر شحنات كل تاجر يطابق اسمه. لمن نطاقه أضيق من الشركة نبدأ من فروعه،
 * وإلا مررنا على كل شحنات التاجر في الفروع الأخرى بحثاً عن القليل الذي يراه.
 */
function ofMerchantNamed(actor: Actor, name: string, slice: Slice): SQL[] {
  const { where: inSlice, end } = latestFirst(slice, sql`s.id`);
  const latest = (merchantIds: SQL, where: SQL) => sql`select recent.id
    from (${merchantIds}) as m(id)
    cross join lateral (select s.id from shipments s
      where s.merchant_id = m.id and ${where} and ${inSlice} ${end}) recent`;
  const named = sql`select * from merchant_ids_named(${name})`;
  if (actor.scope === "company") return [latest(named, sql`true`)];
  const mine = sql`select id from merchants where name ilike ${name} order by id desc limit 100`;
  const branchIds = sql`any ((select app_branch_ids())::integer[])`;
  return [
    latest(mine, sql`s.origin_branch_id = ${branchIds}`),
    latest(named, sql`s.destination_branch_id = ${branchIds}`),
    sql`select id from shipments where current_branch_id = ${branchIds} and ${IS_OPEN}
      and merchant_id in (${named})`,
  ];
}

export class ShipmentReader {
  readonly #db: Db;
  readonly #webOrigin: string;

  constructor(db: Db, webOrigin: string) {
    this.#db = db;
    this.#webOrigin = webOrigin;
  }

  list(
    actor: Actor,
    query: z.output<typeof shipmentListQuery>,
    size = PAGE,
  ): Promise<ShipmentList> {
    return this.#db.asActor(actor, async (tx) => {
      const { q, cursor, ...filters } = query;
      const conditions: (SQL | undefined)[] = [shipmentsInScope(actor)];
      if (q) {
        const isFiltered = Object.values(filters).some((value) => value !== undefined);
        const depth = isFiltered ? Math.max(FILTERED_DEPTH, size + 1) : size + 1;
        conditions.push(inArray(shipments.id, matching(actor, q, { depth, before: cursor })));
      }
      if (query.status) conditions.push(eq(shipments.status, query.status));
      if (query.direction) conditions.push(eq(shipments.direction, query.direction));
      if (query.merchantId) conditions.push(eq(shipments.merchantId, query.merchantId));
      if (query.needsArea) conditions.push(isNull(shipments.areaId));
      if (query.offHours) conditions.push(isNotNull(shipments.offHoursAt));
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
      if (cursor) conditions.push(lt(shipments.id, cursor));

      const rows = await tx
        .select({ id: shipments.id, ...summaryFor(actor) })
        .from(shipments)
        .leftJoin(areas, eq(areas.id, shipments.areaId))
        .where(and(...conditions))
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
      // الملصق عليه المبلغ، ولا حاجة له بعد التسليم
      if (rows.some(({ row }) => FINAL_STATUSES.includes(row.status))) {
        throw new AppError(409, "already_final", "انتهت بعض هذه الشحنات، ولا تحتاج ملصقاً");
      }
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
        trackingUrl: `${this.#webOrigin}/t/${row.trackingToken}`,
      }));
    });
  }
}
