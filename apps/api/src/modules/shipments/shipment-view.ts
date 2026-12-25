/** الشحنة كما يراها المستخدم: القائمة وملف الشحنة */
import {
  availableOperations,
  can,
  maskPhone,
  type Pricing,
  type Shipment,
  type ShipmentEvent,
  type ShipmentSummary,
} from "@dahab/shared";
import { and, asc, eq, gte } from "drizzle-orm";
import type { Tx } from "../../db/client.ts";
import { areas, shipmentEvents, shipments } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { notFound } from "../../lib/errors.ts";
import { branchNameOf, shipmentsInScope } from "../../lib/scope.ts";
import type { ShipmentRow } from "./shipment-row.ts";

export const SUMMARY = {
  number: shipments.number,
  reference: shipments.reference,
  merchantId: shipments.merchantId,
  merchantName: shipments.merchantName,
  storeName: shipments.storeName,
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
export const toSummary = (row: SummaryRow): ShipmentSummary => ({
  ...row,
  recipientPhone: maskPhone(row.recipientPhone),
  createdAt: row.createdAt.toISOString(),
  statusChangedAt: row.statusChangedAt.toISOString(),
});

/** ما يستطيع هذا المستخدم تعديله في بيانات الشحنة الآن */
export function editable(actor: Actor, row: ShipmentRow): Shipment["editable"] {
  const writes = can(actor, "shipments.write");
  const atOrigin = actor.branchId === null || actor.branchId === row.originBranchId;
  if (row.status === "new" && writes && atOrigin) return "all";
  const movable = ["new", "picked_up", "at_warehouse"].includes(row.status);
  const corrects = writes || can(actor, "shipments.follow_up");
  return movable && row.direction === "forward" && corrects ? "address" : "none";
}

/** مصدر الأجرة ونصيب كل فرع منها في قياس الأداء، لمن يحق له رؤية الأسعار */
export function pricingOf(
  actor: Actor,
  row: Pick<ShipmentRow, "fee" | "feeSource" | "agreementId" | "destinationShare">,
): Pricing | null {
  const { fee, feeSource, agreementId, destinationShare } = row;
  if (fee === null || feeSource === null || destinationShare === null) return null;
  if (!can(actor, "prices.read")) return null;
  return {
    source: feeSource,
    agreementId,
    origin: fee - destinationShare,
    destination: destinationShare,
  };
}

/** رابط الزبون. الرمز عشوائي، فلا يُخمَّن من رقم الشحنة */
export const trackingUrl = (webOrigin: string, row: { trackingToken: string }) =>
  `${webOrigin}/t/${row.trackingToken}`;

export async function viewShipment(
  tx: Tx,
  actor: Actor,
  number: string,
  webOrigin: string,
): Promise<Shipment> {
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
    .where(
      and(
        eq(shipmentEvents.shipmentId, row.id),
        // يحصر القراءة في أقسام ما بعد إنشائها
        gte(shipmentEvents.at, row.createdAt),
      ),
    )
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
    pricing: pricingOf(actor, row),
    trackingUrl: trackingUrl(webOrigin, row),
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
    operations: availableOperations(actor, row),
    editable: editable(actor, row),
  };
}
