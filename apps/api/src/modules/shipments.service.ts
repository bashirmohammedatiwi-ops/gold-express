import type {
  Operation,
  operationBody,
  Shipment,
  ShipmentEvent,
  ShipmentList,
  ShipmentState,
  ShipmentSummary,
  shipmentCreateBody,
  shipmentListQuery,
  shipmentUpdateBody,
} from "@dahab/shared";
import {
  availableOperations,
  can,
  FAILURE_REASONS,
  GOVERNORATES,
  isShipmentNumber,
  MAX_POSTPONE_DAYS,
  maskPhone,
  normalizeIraqiMobile,
  OPERATIONS,
  REFUSAL_LABELS,
  refusal,
  shipmentNumber,
  targetBranch,
  toLatinDigits,
} from "@dahab/shared";
import { and, asc, desc, eq, inArray, isNull, lt, or, type SQL, sql } from "drizzle-orm";
import type { z } from "zod";
import type { Db, Tx } from "../db/client.ts";
import { areas, merchants, processedRequests, shipmentEvents, shipments } from "../db/schema.ts";
import type { Actor, RequestMeta } from "../lib/actor.ts";
import { changes, writeAudit } from "../lib/audit.ts";
import { newToken } from "../lib/crypto.ts";
import { AppError, invalidField, notFound } from "../lib/errors.ts";
import { priceShipment } from "./catalog.service.ts";
import { branchNameOf, escapeLike, IS_LATE, inBranches, shipmentsInScope } from "./scope.ts";

const PAGE = 50;

type Row = typeof shipments.$inferSelect;
type Patch = Partial<typeof shipments.$inferInsert>;
type EventInput = Omit<typeof shipmentEvents.$inferInsert, "shipmentId" | "status">;
type OperationInput = z.output<typeof operationBody>;

const stateOf = (row: Row): ShipmentState => row;

const SUMMARY = {
  number: shipments.number,
  reference: shipments.reference,
  merchantId: shipments.merchantId,
  merchantName: shipments.merchantName,
  recipientName: shipments.recipientName,
  recipientPhone: shipments.recipientPhone,
  governorate: shipments.governorate,
  areaName: areas.name,
  originBranchName: branchNameOf(shipments.originBranchId),
  destinationBranchName: branchNameOf(shipments.destinationBranchId),
  currentBranchName: branchNameOf(shipments.currentBranchId),
  codAmount: shipments.codAmount,
  status: shipments.status,
  direction: shipments.direction,
  holderType: shipments.holderType,
  holderName: shipments.holderName,
  attempts: shipments.attempts,
  failureReason: shipments.failureReason,
  postponedTo: shipments.postponedTo,
  createdAt: shipments.createdAt,
  statusChangedAt: shipments.statusChangedAt,
};

type SummaryRow = Omit<ShipmentSummary, "createdAt" | "statusChangedAt"> & {
  createdAt: Date;
  statusChangedAt: Date;
};
const toSummary = (row: SummaryRow): ShipmentSummary => ({
  ...row,
  recipientPhone: maskPhone(row.recipientPhone),
  createdAt: row.createdAt.toISOString(),
  statusChangedAt: row.statusChangedAt.toISOString(),
});

/** ما يتغير في الشحنة مع كل عملية. الشروط فُحصت قبله في refusal */
function patchFor(operation: Operation, row: Row, actor: Actor, input: OperationInput): Patch {
  const mine = {
    holderType: "courier",
    holderUserId: actor.id,
    holderName: actor.fullName,
  } as const;
  const noOne = { holderUserId: null, holderName: null, stationId: null } as const;
  const stored = {
    status: "at_warehouse",
    holderType: "branch",
    holderUserId: null,
    holderName: null,
    stationId: actor.stationId,
  } as const;

  switch (operation) {
    case "cancel":
      return { status: "cancelled" };
    case "pick_up":
      return { status: "picked_up", ...mine };
    case "warehouse_in":
    case "back_to_warehouse":
      return stored;
    case "load_transfer":
      return { status: "in_transit", nextBranchId: targetBranch(row), stationId: null, ...mine };
    case "arrive":
      return {
        ...stored,
        currentBranchId: row.nextBranchId ?? row.currentBranchId,
        nextBranchId: null,
      };
    case "go_out":
      return {
        status: "out_for_delivery",
        ...mine,
        stationId: null,
        courierId: actor.id,
        courierName: actor.fullName,
        attempts: row.attempts + 1,
        failureReason: null,
        postponedTo: null,
      };
    case "hand_over":
      return { ...mine, courierId: actor.id, courierName: actor.fullName };
    case "deliver":
    case "force_deliver":
      return {
        status: "delivered",
        holderType: "customer",
        ...noOne,
        failureReason: null,
        postponedTo: null,
      };
    case "fail_attempt":
      return { failureReason: input.reason ?? null, postponedTo: null };
    case "postpone":
      return { postponedTo: input.postponedTo ?? null, failureReason: null };
    case "confirm_return":
      return { direction: "return", postponedTo: null };
    case "resend":
      return { direction: "forward", failureReason: null };
    case "return_to_merchant":
      return { status: "returned", holderType: "merchant", ...noOne };
    case "declare_lost":
      return { status: "lost", holderType: "none", ...noOne, nextBranchId: null };
    case "correct_delivery":
      return {
        status: "out_for_delivery",
        holderType: "courier",
        holderUserId: row.courierId,
        holderName: row.courierName,
      };
  }
}

const baghdadDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Baghdad" });

function assertInput(input: OperationInput): void {
  const { needs } = OPERATIONS[input.operation];
  if (needs === "note" && !input.note) throw invalidField("note", "اكتب السبب");
  if (needs === "reason" && !input.reason) throw invalidField("reason", "اختر سبب عدم التسليم");
  if (needs === "date") {
    const day = 86_400_000;
    const first = baghdadDay.format(Date.now() + day);
    const last = baghdadDay.format(Date.now() + MAX_POSTPONE_DAYS * day);
    if (!input.postponedTo || input.postponedTo < first || input.postponedTo > last) {
      throw invalidField("postponedTo", `اختر موعداً خلال ${MAX_POSTPONE_DAYS} أيام`);
    }
  }
}

/** ما يستطيع هذا المستخدم تعديله في بيانات الشحنة الآن */
function editable(actor: Actor, row: Row): Shipment["editable"] {
  const writes = can(actor.role, "shipments.write");
  const atOrigin = actor.branchId === null || actor.branchId === row.originBranchId;
  if (row.status === "new" && writes && atOrigin) return "all";
  const movable = ["new", "picked_up", "at_warehouse"].includes(row.status);
  const corrects = writes || actor.role === "support";
  return movable && row.direction === "forward" && corrects ? "address" : "none";
}
const ADDRESS_FIELDS = [
  "governorate",
  "areaId",
  "address",
  "recipientName",
  "recipientPhone",
  "recipientPhone2",
];

export class ShipmentsService {
  readonly #db: Db;
  readonly #webOrigin: string;

  constructor(db: Db, webOrigin: string) {
    this.#db = db;
    this.#webOrigin = webOrigin;
  }

  // ─── القراءة ───
  list(actor: Actor, query: z.output<typeof shipmentListQuery>): Promise<ShipmentList> {
    return this.#db.asActor(actor, async (tx) => {
      const conditions: (SQL | undefined)[] = [shipmentsInScope(actor)];
      if (query.q) conditions.push(inArray(shipments.id, this.#matching(query.q)));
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
      const page = rows.slice(0, PAGE);
      return {
        items: page.map(({ id: _, ...row }) => toSummary(row)),
        nextCursor: rows.length > PAGE ? (page.at(-1)?.id ?? null) : null,
      };
    });
  }

  /**
   * كل طريق بحث له فهرسه، ونجمعها بـ union بدل or،
   * لأن or يدفع القاعدة أحياناً إلى المرور على ملايين الشحنات.
   */
  #matching(q: string): SQL {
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

  get(actor: Actor, number: string): Promise<Shipment> {
    return this.#db.asActor(actor, (tx) => this.#view(tx, actor, number));
  }

  async #view(tx: Tx, actor: Actor, number: string): Promise<Shipment> {
    const [found] = await tx
      .select({ summary: SUMMARY, row: shipments })
      .from(shipments)
      .leftJoin(areas, eq(areas.id, shipments.areaId))
      .where(and(eq(shipments.number, number), shipmentsInScope(actor)));
    if (!found) throw notFound("الشحنة");
    const { summary, row } = found;
    const events = await tx
      .select({ event: shipmentEvents, branchName: branchNameOf(shipmentEvents.branchId) })
      .from(shipmentEvents)
      .where(eq(shipmentEvents.shipmentId, row.id))
      .orderBy(asc(shipmentEvents.id));

    return {
      ...toSummary(summary),
      areaId: row.areaId,
      address: row.address,
      declaredValue: row.declaredValue,
      hasSecondPhone: row.recipientPhone2 !== null,
      pieces: row.pieces,
      description: row.description,
      notes: row.notes,
      allowOpen: row.allowOpen,
      fee: row.fee,
      performance: performanceOf(actor, row),
      trackingUrl: this.#trackingUrl(row),
      events: events.map(
        ({ event, branchName }): ShipmentEvent => ({
          id: event.id,
          at: event.at.toISOString(),
          type: event.type,
          status: event.status,
          actorName: event.actorName,
          branchName,
          reason: event.reason,
          note: event.note,
          details: event.details,
        }),
      ),
      operations: availableOperations(actor, stateOf(row)),
      editable: editable(actor, row),
    };
  }

  #trackingUrl = (row: { trackingToken: string }) => `${this.#webOrigin}/t/${row.trackingToken}`;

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
        trackingUrl: this.#trackingUrl(row),
      }));
    });
  }

  // ─── الإنشاء والتعديل ───
  quote(actor: Actor, merchantId: number, areaId: number) {
    return this.#db.asActor(actor, async (tx) => {
      const merchant = await this.#merchant(tx, actor, merchantId);
      const priced = await this.#price(tx, merchant, areaId, null, new Date());
      return { fee: priced.fee, performance: performanceOf(actor, priced) };
    });
  }

  create(actor: Actor, input: z.output<typeof shipmentCreateBody>): Promise<Shipment> {
    return this.#db.asActor(actor, async (tx) => {
      const { requestId, ...fields } = input;
      const existing = await this.#claim(tx, actor, requestId);
      if (existing) return this.#view(tx, actor, existing);

      const merchant = await this.#merchant(tx, actor, fields.merchantId);
      const createdAt = new Date();
      const placed =
        fields.areaId === null
          ? {}
          : await this.#price(tx, merchant, fields.areaId, fields.governorate, createdAt);
      const sequence = await tx.execute<{ n: string }>(
        sql`select nextval('shipment_number_seq') as n`,
      );
      const [row] = await tx
        .insert(shipments)
        .values({
          ...fields,
          ...placed,
          number: shipmentNumber(Number(sequence.rows[0]?.n)),
          trackingToken: newToken().slice(0, 24),
          merchantName: merchant.name,
          originBranchId: merchant.branchId,
          currentBranchId: merchant.branchId,
          createdAt,
          statusChangedAt: createdAt,
        })
        .returning();
      if (!row) throw new Error("insert returned no row");
      await this.#record(tx, row, {
        type: "create",
        actorId: actor.id,
        actorName: actor.fullName,
        branchId: actor.branchId ?? row.originBranchId,
      });
      await bumpDay(tx, createdAt, row.originBranchId, { created: 1 });
      await this.#complete(tx, requestId, row.id);
      return this.#view(tx, actor, row.number);
    });
  }

  update(actor: Actor, number: string, input: z.output<typeof shipmentUpdateBody>) {
    return this.#db.asActor(actor, async (tx) => {
      const row = await this.#lock(tx, actor, number);
      const mode = editable(actor, row);
      const allowed = mode === "all" || Object.keys(input).every((k) => ADDRESS_FIELDS.includes(k));
      if (mode === "none" || !allowed) {
        throw new AppError(
          409,
          "not_editable",
          "لا يمكن تعديل هذه البيانات في حالة الشحنة الحالية",
        );
      }
      const patch: Patch = { ...input };
      const areaId = input.areaId === undefined ? row.areaId : input.areaId;
      const governorate = input.governorate ?? row.governorate;
      if (areaId === null) {
        if (mode !== "all" && row.areaId !== null) throw invalidField("areaId", "اختر المنطقة");
        Object.assign(patch, UNPRICED);
      } else if (areaId !== row.areaId || governorate !== row.governorate) {
        const merchant = await this.#merchant(tx, null, row.merchantId, row);
        // بسعر يوم الإنشاء، فلا يمس سعر جديد شحنة قديمة
        Object.assign(patch, await this.#price(tx, merchant, areaId, governorate, row.createdAt));
      }
      const diff = changes(row, patch);
      if (!diff) return this.#view(tx, actor, number);
      await tx.update(shipments).set(patch).where(eq(shipments.id, row.id));
      await this.#record(tx, row, {
        type: "edit",
        actorId: actor.id,
        actorName: actor.fullName,
        branchId: actor.branchId ?? row.currentBranchId,
        details: { before: hideInternal(diff.before), after: hideInternal(diff.after) },
      });
      return this.#view(tx, actor, number);
    });
  }

  /** null للمنفذ يعني شحنة موجودة، فقد يكون التاجر لفرع لا يراه المنفذ */
  async #merchant(
    tx: Tx,
    actor: Actor | null,
    id: number,
    existing?: { merchantName: string; originBranchId: number },
  ) {
    const [row] = await tx
      .select()
      .from(merchants)
      .where(and(eq(merchants.id, id), actor ? inBranches(actor, merchants.branchId) : undefined));
    if (row) {
      if (!existing && !row.isActive) throw invalidField("merchantId", "التاجر متوقف");
      return existing ? { ...row, branchId: existing.originBranchId } : row;
    }
    if (!existing) throw invalidField("merchantId", "التاجر غير موجود");
    throw new AppError(
      403,
      "origin_only",
      "تغيير المنطقة يغير الأجرة، ويقدر عليه فرع المصدر أو الإدارة العامة",
    );
  }

  async #price(
    tx: Tx,
    merchant: { id: number; priceListId: number | null; branchId: number },
    areaId: number,
    governorate: string | null,
    at: Date,
  ) {
    const [area] = await tx.select().from(areas).where(eq(areas.id, areaId));
    if (!area?.isActive) throw invalidField("areaId", "المنطقة غير موجودة");
    if (governorate !== null && area.governorate !== governorate) {
      throw invalidField("areaId", "المنطقة ليست من هذه المحافظة");
    }
    const priced = await priceShipment(tx, {
      merchantId: merchant.id,
      priceListId: merchant.priceListId,
      originBranchId: merchant.branchId,
      area,
      at,
    });
    return { ...priced, areaId, destinationBranchId: area.branchId };
  }

  // ─── العمليات ───
  perform(actor: Actor, number: string, input: OperationInput) {
    return this.#db.asActor(actor, async (tx) => {
      const { operation } = input;
      if (await this.#claim(tx, actor, input.requestId, number)) {
        return resultOf(await this.#lock(tx, actor, number));
      }
      assertInput(input);
      const row = await this.#lock(tx, actor, number);
      const refused = refusal(operation, actor, stateOf(row));
      if (refused) {
        throw new AppError(
          refused === "not_your_role" ? 403 : 409,
          refused,
          REFUSAL_LABELS[refused],
        );
      }

      const now = new Date();
      const patch = patchFor(operation, row, actor, input);
      if (patch.status && patch.status !== row.status) patch.statusChangedAt = now;
      const [after] = await tx
        .update(shipments)
        .set(patch)
        .where(eq(shipments.id, row.id))
        .returning();
      if (!after) throw notFound("الشحنة");

      await this.#record(tx, after, {
        at: now,
        type: operation,
        actorId: actor.id,
        actorName: actor.fullName,
        branchId: actor.branchId ?? after.currentBranchId,
        stationId: actor.stationId,
        reason: input.reason ?? null,
        note: input.note ?? null,
        lat: input.lat ?? null,
        lng: input.lng ?? null,
        details: detailsOf(operation, row, after),
      });
      await this.#countOperation(tx, operation, row, now);
      await this.#complete(tx, input.requestId, row.id);
      return resultOf(after);
    });
  }

  #countOperation(tx: Tx, operation: Operation, before: Row, now: Date) {
    const branch = before.currentBranchId;
    switch (operation) {
      case "go_out":
        return bumpDay(tx, now, branch, { out: 1 });
      case "deliver":
      case "force_deliver":
        return bumpDay(tx, now, branch, { delivered: 1, collected: before.codAmount });
      case "fail_attempt":
        // تغيير السبب في الخروج نفسه ليس فشلاً ثانياً
        return before.failureReason === null ? bumpDay(tx, now, branch, { failed: 1 }) : undefined;
      case "return_to_merchant":
        return bumpDay(tx, now, branch, { returned: 1 });
      case "correct_delivery":
        // يُطرح من يوم التسليم نفسه، فلا يظهر رقم سالب في يوم التصحيح
        return bumpDay(tx, before.statusChangedAt, branch, {
          delivered: -1,
          collected: -before.codAmount,
        });
      default:
        return undefined;
    }
  }

  async #lock(tx: Tx, actor: Actor, number: string): Promise<Row> {
    const [row] = await tx
      .select()
      .from(shipments)
      .where(and(eq(shipments.number, number), shipmentsInScope(actor)))
      .for("update");
    if (!row) throw notFound("الشحنة");
    return row;
  }

  async #record(tx: Tx, row: Row, event: EventInput): Promise<void> {
    await tx.insert(shipmentEvents).values({ ...event, shipmentId: row.id, status: row.status });
  }

  /**
   * يحجز رقم العملية. إذا نُفذت سابقاً يرجع رقم شحنتها، فلا تتكرر.
   * طلبان متزامنان بالرقم نفسه: الثاني ينتظر الأول ثم يجد نتيجته.
   */
  async #claim(tx: Tx, actor: Actor, id: string, number?: string): Promise<string | null> {
    const claimed = await tx
      .insert(processedRequests)
      .values({ id, actorId: actor.id })
      .onConflictDoNothing()
      .returning({ id: processedRequests.id });
    if (claimed.length > 0) return null;
    const [previous] = await tx
      .select({ actorId: processedRequests.actorId, number: shipments.number })
      .from(processedRequests)
      .innerJoin(shipments, eq(shipments.id, processedRequests.shipmentId))
      .where(eq(processedRequests.id, id));
    if (previous?.actorId !== actor.id || (number && previous.number !== number)) {
      throw new AppError(409, "request_reused", "رقم العملية مستعمل لعملية أخرى");
    }
    return previous.number;
  }

  #complete = (tx: Tx, id: string, shipmentId: number) =>
    tx.update(processedRequests).set({ shipmentId }).where(eq(processedRequests.id, id));
}

/** نصيب كل فرع من الأجرة في قياس الأداء، لمن يحق له رؤية الأسعار */
function performanceOf(
  actor: Actor,
  { fee, destinationShare }: { fee: number | null; destinationShare: number | null },
) {
  if (fee === null || destinationShare === null || !can(actor.role, "prices.read")) return null;
  return { origin: fee - destinationShare, destination: destinationShare };
}

const UNPRICED: Patch = {
  areaId: null,
  destinationBranchId: null,
  fee: null,
  destinationShare: null,
};

/** الخط الزمني يراه كل الفروع، فلا يظهر فيه قياس الأداء ولا أرقام الهاتف كاملة */
function hideInternal(values: Record<string, unknown>): Record<string, unknown> {
  const shown = Object.entries(values)
    .filter(([key]) => key !== "destinationShare")
    .map(([key, value]) => [
      key,
      key.startsWith("recipientPhone") && typeof value === "string" ? maskPhone(value) : value,
    ]);
  return Object.fromEntries(shown);
}

function detailsOf(operation: Operation, before: Row, after: Row): Record<string, unknown> | null {
  switch (operation) {
    case "deliver":
    case "force_deliver":
      return { collected: after.codAmount, courier: before.holderName };
    case "correct_delivery":
      return { reversed: after.codAmount, courier: before.courierName };
    case "hand_over":
      return { from: before.holderName };
    case "back_to_warehouse":
      return {
        from: before.holderName,
        reason: before.failureReason && FAILURE_REASONS[before.failureReason],
      };
    case "postpone":
      return { postponedTo: after.postponedTo };
    default:
      return null;
  }
}

const resultOf = ({ number, status, direction, holderName }: Row) => ({
  number,
  status,
  direction,
  holderName,
});

async function bumpDay(
  tx: Tx,
  at: Date,
  branchId: number,
  n: {
    created?: number;
    out?: number;
    delivered?: number;
    failed?: number;
    returned?: number;
    collected?: number;
  },
): Promise<void> {
  await tx.execute(sql`select bump_branch_day(${at.toISOString()}::timestamptz, ${branchId}::int,
    ${n.created ?? 0}::int, ${n.out ?? 0}::int, ${n.delivered ?? 0}::int,
    ${n.failed ?? 0}::int, ${n.returned ?? 0}::int, ${n.collected ?? 0}::bigint)`);
}
