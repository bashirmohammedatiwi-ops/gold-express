/** عمل المسح المفتوح: من يفتحه، وعلى ماذا، وما ينتظر المسح فيه */
import {
  can,
  type MissingItem,
  type Permission,
  type ScanCounters,
  type ScanKind,
  type scanSessionBody,
} from "@dahab/shared";
import {
  and,
  asc,
  desc,
  eq,
  isNotNull,
  isNull,
  lte,
  ne,
  notExists,
  notInArray,
  or,
  type SQL,
  sql,
} from "drizzle-orm";
import type { z } from "zod";
import type { Tx } from "../../db/client.ts";
import {
  areas,
  bags,
  branches,
  merchants,
  scanSessions,
  scans,
  shipments,
  trips,
} from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { AppError, forbidden, invalidField, notFound } from "../../lib/errors.ts";
import { branchesInScope, inBranches } from "../../lib/scope.ts";
import { IS_MISSING } from "../cases/shipment-cases.ts";
import { type HeldRow, heldBy, lockCourier, viewHeld } from "../courier-days/held.ts";
import { IS_ON_ITS_WAY_BACK } from "../handovers/handover-items.ts";
import { HEADED_TO, IN_CARRIER_LIST, SHIPMENT_LOCK } from "../shipments/shipment-row.ts";
import { isOfOrderWith } from "./order-scan.ts";

export type SessionRow = typeof scanSessions.$inferSelect;
type Subject = Pick<SessionRow, "courierId" | "tripId" | "bagId" | "merchantId" | "subject">;
const NO_SUBJECT: Subject = {
  courierId: null,
  tripId: null,
  bagId: null,
  merchantId: null,
  subject: null,
};

/** الباقي مع المندوب يمسحه شاهد، وكل ما عداه عمل المخزن */
export const permissionFor = (kind: ScanKind): Permission =>
  kind === "keep" ? "couriers.witness" : "shipments.store";

export function assertMayScan(actor: Actor, kind: ScanKind): void {
  if (!can(actor, permissionFor(kind))) throw forbidden();
}

export async function assertWorksAt(tx: Tx, actor: Actor, branchId: number): Promise<void> {
  const [branch] = await tx
    .select({ id: branches.id })
    .from(branches)
    .where(and(eq(branches.id, branchId), branches.isActive, branchesInScope(actor)));
  if (!branch) throw invalidField("branchId", "اختر فرعاً تعمل فيه");
}

export async function lockSession(tx: Tx, actor: Actor, id: number): Promise<SessionRow> {
  const [session] = await tx
    .select()
    .from(scanSessions)
    .where(and(eq(scanSessions.id, id), inBranches(actor, scanSessions.branchId)))
    .for("update");
  if (!session) throw notFound("عمل المسح");
  assertMayScan(actor, session.kind);
  if (session.closedAt)
    throw new AppError(409, "session_closed", "أُنهي هذا المسح. ابدأ مسحاً جديداً");
  return session;
}

/** ما اختاره الموظف قبل البدء، بعد التأكد أنه يخص هذا الفرع وما زال مفتوحاً */
export async function subjectOf(
  tx: Tx,
  { kind, branchId, ...chosen }: z.output<typeof scanSessionBody>,
): Promise<Subject> {
  switch (kind) {
    case "receive":
    case "stocktake":
      return NO_SUBJECT;
    case "back":
    case "go_out":
    case "hand_over":
    case "keep":
      return courierSubject(tx, kind, branchId, chosen.courierId);
    case "load":
    case "arrive":
      return tripSubject(tx, kind, branchId, chosen.tripId);
    case "bag":
    case "unbag":
      return bagSubject(tx, branchId, chosen.bagId);
    case "to_merchant":
      return merchantSubject(tx, chosen.merchantId);
  }
}

async function courierSubject(tx: Tx, kind: ScanKind, branchId: number, id?: string) {
  if (id === undefined) throw invalidField("courierId", "اختر المندوب");
  const courier = await lockCourier(tx, id);
  // المتوقف لا يأخذ شيئاً، لكن ما معه يعود أو يُنقل
  const takes = kind === "go_out" || kind === "hand_over";
  if (courier.branchId !== branchId || (takes && !courier.isActive)) {
    throw invalidField("courierId", "اختر مندوباً يعمل في هذا الفرع");
  }
  return { ...NO_SUBJECT, courierId: id, subject: courier.fullName };
}

async function tripSubject(tx: Tx, kind: ScanKind, branchId: number, id?: number) {
  if (id === undefined) throw invalidField("tripId", "اختر الرحلة");
  const [trip] = await tx.select().from(trips).where(eq(trips.id, id));
  const here = kind === "load" ? trip?.fromBranchId : trip?.toBranchId;
  if (!trip || here !== branchId) throw invalidField("tripId", "اختر رحلة لهذا الفرع");
  if (kind === "load" && trip.status !== "loading") {
    throw new AppError(409, "trip_left", "انطلقت الرحلة أو أُغلقت");
  }
  if (trip.status === "cancelled") throw new AppError(409, "trip_closed", "أُلغيت الرحلة");
  return { ...NO_SUBJECT, tripId: id, subject: `رحلة ${id} مع ${trip.driverName}` };
}

async function bagSubject(tx: Tx, branchId: number, id?: number) {
  if (id === undefined) throw invalidField("bagId", "اختر الكيس");
  const [bag] = await tx.select().from(bags).where(eq(bags.id, id));
  if (!bag || bag.fromBranchId !== branchId) throw invalidField("bagId", "اختر كيساً من هذا الفرع");
  if (bag.status !== "open") throw new AppError(409, "bag_closed", "الكيس مغلق");
  return { ...NO_SUBJECT, bagId: id, subject: bag.code };
}

async function merchantSubject(tx: Tx, id?: number) {
  if (id === undefined) throw invalidField("merchantId", "اختر التاجر");
  const [merchant] = await tx
    .select({ name: merchants.name })
    .from(merchants)
    .where(eq(merchants.id, id));
  if (!merchant) throw invalidField("merchantId", "التاجر غير موجود");
  return { ...NO_SUBJECT, merchantId: id, subject: merchant.name };
}

/** ما ينتظر المسح ولم يُمسح. يتغير مع كل مسحة، من هذا الجهاز أو غيره. null لما لا ينتظر شيئاً */
function waitingIn(tx: Tx, session: SessionRow): SQL | undefined | null {
  const { kind, branchId } = session;
  const stored = and(eq(shipments.currentBranchId, branchId), eq(shipments.status, "at_warehouse"));
  const mayLeave = and(stored, sql`not ${IN_CARRIER_LIST}`);
  switch (kind) {
    case "receive":
      return and(eq(shipments.currentBranchId, branchId), eq(shipments.status, "picked_up"));
    case "load":
      return and(
        mayLeave,
        sql`${HEADED_TO} = (select ${trips.toBranchId} from ${trips} where ${trips.id} = ${session.tripId})`,
      );
    case "arrive":
      return sql`${shipments.tripId} = ${session.tripId}`;
    case "go_out":
      return and(
        mayLeave,
        or(
          sql`${shipments.plannedCourierId} = ${session.courierId}`,
          isOfOrderWith(session.courierId),
        ),
      );
    case "bag":
      return and(
        mayLeave,
        isNull(shipments.bagId),
        sql`${HEADED_TO} = (select ${bags.toBranchId} from ${bags} where ${bags.id} = ${session.bagId})`,
      );
    case "to_merchant":
      return and(
        stored,
        eq(shipments.originBranchId, branchId),
        eq(shipments.direction, "return"),
        sql`${shipments.merchantId} = ${session.merchantId}`,
        sql`not ${IS_ON_ITS_WAY_BACK}`,
      );
    case "stocktake":
      return and(
        stored,
        // ما دخل المخزن أثناء الجرد لا يُحسب ناقصاً
        lte(shipments.statusChangedAt, session.openedAt),
        sql`not ${IS_MISSING}`,
        sql`not ${IS_ON_ITS_WAY_BACK}`,
        notExists(
          tx
            .select({ one: sql`1` })
            .from(scans)
            .where(
              and(
                eq(scans.sessionId, session.id),
                eq(scans.shipmentId, shipments.id),
                isNull(scans.refusal),
              ),
            ),
        ),
      );
    default:
      return null;
  }
}

/** ما بعهدة المندوب وينتظر مسحه: كله عند الإقفال، وما يجب أن يعود عند الرجوع */
async function waitingWithCourier(tx: Tx, { kind, courierId }: SessionRow): Promise<HeldRow[]> {
  if (courierId === null) return [];
  const courier = await lockCourier(tx, courierId);
  const held = await heldBy(tx, eq(shipments.holderUserId, courierId));
  return held.filter((row) => {
    const { needs, mustReturn, isMissing } = viewHeld(row, courier);
    return kind === "keep" ? needs !== null : mustReturn !== null && !isMissing;
  });
}
const isWithCourier = ({ kind }: SessionRow) => kind === "keep" || kind === "back";

async function countWaiting(tx: Tx, session: SessionRow): Promise<number> {
  if (isWithCourier(session)) return (await waitingWithCourier(tx, session)).length;
  const waiting = waitingIn(tx, session);
  return waiting === null ? 0 : tx.$count(shipments, waiting);
}

export async function waitingItems(
  tx: Tx,
  session: SessionRow,
  limit: number,
): Promise<MissingItem[]> {
  if (isWithCourier(session)) {
    return (await waitingWithCourier(tx, session)).slice(0, limit).map(({ row, areaName }) => ({
      number: row.number,
      recipientName: row.recipientName,
      areaName,
      merchantName: row.merchantName,
      codAmount: row.codAmount,
    }));
  }
  const waiting = waitingIn(tx, session);
  if (waiting === null) return [];
  return tx
    .select({
      number: shipments.number,
      recipientName: shipments.recipientName,
      areaName: areas.name,
      merchantName: shipments.merchantName,
      codAmount: shipments.codAmount,
    })
    .from(shipments)
    .leftJoin(areas, eq(areas.id, shipments.areaId))
    .where(waiting)
    .orderBy(asc(areas.name), asc(shipments.id))
    .limit(limit);
}

/** الجرد: الشحنات نفسها مقفلة، ليُبلّغ عن فقدانها */
export const lockWaiting = (tx: Tx, session: SessionRow) => {
  const waiting = waitingIn(tx, session);
  if (waiting === null) throw new Error(`${session.kind} does not wait for shipments`);
  return tx.select().from(shipments).where(waiting).orderBy(asc(shipments.id)).for(SHIPMENT_LOCK);
};

/** كل ما كُتب على ما قُبل: قد يُمسح وصله، فيُسأل عنه ويُقبل برقمنا */
function acceptedCodes(tx: Tx, { id }: SessionRow) {
  const accepted = and(eq(scans.sessionId, id), isNull(scans.refusal));
  const written = (code: typeof shipments.oldNumber | typeof shipments.reference) =>
    tx
      .select({ code: sql<string>`${code}` })
      .from(scans)
      .innerJoin(shipments, eq(shipments.id, scans.shipmentId))
      .where(and(accepted, isNotNull(code)));
  return tx
    .select({ code: scans.code })
    .from(scans)
    .where(accepted)
    .unionAll(written(shipments.oldNumber))
    .unionAll(written(shipments.reference));
}

/** المرفوض وهو أمامنا: يوضع جانباً عند الإنهاء. من رُفض أو سُئل عنه ثم قُبل ليس منه */
const setAside = (tx: Tx, session: SessionRow) =>
  tx
    .selectDistinctOn([scans.code], { code: scans.code, message: scans.message })
    .from(scans)
    .where(
      and(
        eq(scans.sessionId, session.id),
        ne(scans.refusal, "already_scanned"),
        notInArray(scans.code, acceptedCodes(tx, session)),
      ),
    )
    .orderBy(scans.code, desc(scans.id));
export const asideOf = (tx: Tx, session: SessionRow, size: number) =>
  setAside(tx, session).limit(size);

export async function countersOf(tx: Tx, session: SessionRow): Promise<ScanCounters> {
  const missing = session.closedAt ? 0 : await countWaiting(tx, session);
  const extra = session.refused === 0 ? 0 : await tx.$count(setAside(tx, session).as("aside"));
  return { expected: session.scanned + missing, scanned: session.scanned, missing, extra };
}
