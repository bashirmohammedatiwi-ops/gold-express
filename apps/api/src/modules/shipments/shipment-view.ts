/** الشحنة كما يراها المستخدم: القائمة وملف الشحنة */
import {
  availableOperations,
  can,
  type InOrder,
  maskPhone,
  type Operation,
  type Operator,
  type Pricing,
  parcelHandling,
  parcelOf,
  type Shipment,
  type ShipmentEvent,
  type ShipmentPart,
  type ShipmentSummary,
  STATUS_LABELS,
  visitsProven,
  worksIn,
} from "@dahab/shared";
import { and, asc, eq, gte, sql } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { areas, merchants, shipmentEvents, shipments } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { notFound } from "../../lib/errors.ts";
import { visibleAmount } from "../../lib/hidden-cash.ts";
import { branchNameOf, shipmentsInScope } from "../../lib/scope.ts";
import { workplaceOf } from "../../lib/workplace.ts";
import { isDaySettled } from "../courier-days/duty.ts";
import { placeOf } from "../delivery-proof/delivery-place.ts";
import { feePaidSeen } from "../money/fee-paid.ts";
import { waitingStep } from "../reasons/automatic-plan.ts";
import { isLinkStopped } from "../tracking/tracked.ts";
import { internalNoteOf } from "./internal-note.ts";
import { moneyAnswer } from "./money-answer.ts";
import { operatorOf } from "./operator.ts";
import { siblingsOf } from "./order-parcels.ts";
import type { ShipmentRow } from "./shipment-row.ts";

/** أعمدة القائمة. المبلغ يُضاف منها حسب من يقرأ */
const SUMMARY = {
  number: shipments.number,
  reference: shipments.reference,
  oldNumber: shipments.oldNumber,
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
  pieces: shipments.pieces,
  fee: shipments.fee,
  status: shipments.status,
  direction: shipments.direction,
  holderType: shipments.holderType,
  holderName: shipments.holderName,
  courierName: shipments.courierName,
  attempts: shipments.attempts,
  failureReason: shipments.failureReason,
  reasonText: shipments.reasonText,
  postponedTo: shipments.postponedTo,
  orderNumber: shipments.orderNumber,
  parcelNo: shipments.parcelNo,
  parcelCount: shipments.parcelCount,
  createdAt: shipments.createdAt,
  statusChangedAt: shipments.statusChangedAt,
};

export const summaryFor = (actor: Actor) => ({ ...SUMMARY, codAmount: visibleAmount(actor) });

type SummaryRow = Omit<ShipmentSummary, "createdAt" | "statusChangedAt" | "parcel"> &
  InOrder & {
    createdAt: Date;
    statusChangedAt: Date;
  };
export const toSummary = (
  actor: Actor,
  { orderNumber, parcelNo, parcelCount, ...row }: SummaryRow,
): ShipmentSummary => ({
  ...row,
  parcel: parcelOf({ orderNumber, parcelNo, parcelCount }),
  recipientPhone: actor.seesPhones ? row.recipientPhone : maskPhone(row.recipientPhone),
  createdAt: row.createdAt.toISOString(),
  statusChangedAt: row.statusChangedAt.toISOString(),
});

/** ما يستطيع هذا المستخدم تعديله في بيانات الشحنة الآن */
export function editable(operator: Operator, row: ShipmentRow): Shipment["editable"] {
  const writes = can(operator, "shipments.write");
  if (row.status === "new" && writes && worksIn(operator, row.originBranchId)) return "all";
  const movable = ["new", "picked_up", "at_warehouse"].includes(row.status);
  const corrects = writes || can(operator, "shipments.follow_up");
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

/** ما قبضه المندوب مكتوب في حدث التسليم أيضاً */
const hidden = (values: unknown): unknown => {
  if (typeof values !== "object" || values === null) return values;
  const { codAmount: _, ...rest } = values as Record<string, unknown>;
  return rest;
};
export function withoutAmount(details: ShipmentEvent["details"]): ShipmentEvent["details"] {
  if (!details) return null;
  const { collected: _, feePaid: __, before, after, ...rest } = details;
  return {
    ...rest,
    ...(before !== undefined && { before: hidden(before), after: hidden(after) }),
  };
}

/**
 * تسليم يومه مفتوح يُصحح ويعود إلى المندوب. وبعد إقفاله يُلغى وتدخل الشحنة المخزن.
 * والراجع يُؤكد من هنا بعد أن تنتهي زياراتها، وقبلها من نتيجة اتصال.
 */
async function operationsOn(tx: Tx, operator: Operator, row: ShipmentRow): Promise<Operation[]> {
  const available = availableOperations(operator, row);
  if (available.includes("confirm_return")) {
    const { rules } = await workplaceOf(tx, row.currentBranchId);
    return visitsProven(row, rules)
      ? available
      : available.filter((operation) => operation !== "confirm_return");
  }
  if (!available.includes("cancel_delivery") || row.courierId === null) return available;
  const isSettled = await isDaySettled(tx, row.courierId, row.statusChangedAt);
  const notNow: Operation = isSettled ? "correct_delivery" : "cancel_delivery";
  return available.filter((operation) => operation !== notNow);
}

const partsOf = (tx: Tx, { id }: ShipmentRow): Promise<ShipmentPart[]> =>
  tx
    .select({
      number: shipments.number,
      status: shipments.status,
      description: shipments.description,
    })
    .from(shipments)
    .where(eq(shipments.splitFromId, id))
    .orderBy(asc(shipments.id));

/** حساب الشركة قد لا يراه هذا الفرع، واسمها يظهر لمن يرى الشحنة */
async function carrierOf(tx: Tx, { carrierId, carrierNumber }: ShipmentRow) {
  if (carrierId === null) return null;
  const [found] = await elevated(tx, () =>
    tx.select({ name: merchants.name }).from(merchants).where(eq(merchants.id, carrierId)),
  );
  return { id: carrierId, name: found?.name ?? "", number: carrierNumber };
}

export async function viewShipment(tx: Tx, actor: Actor, number: string): Promise<Shipment> {
  const [found] = await tx
    .select({
      summary: summaryFor(actor),
      row: shipments,
      splitFrom: sql<string | null>`(select origin.number from shipments origin
        where origin.id = "shipments"."split_from_id")`,
    })
    .from(shipments)
    .leftJoin(areas, eq(areas.id, shipments.areaId))
    .where(and(eq(shipments.number, number), shipmentsInScope(actor)));
  if (!found) throw notFound("الشحنة");
  const { summary, row, splitFrom } = found;
  const operator = await operatorOf(tx, actor);
  const paid = await feePaidSeen(tx, actor, row.id);
  const isHidden = summary.codAmount === null || paid.isHidden;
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
    ...toSummary(actor, summary),
    storeId: row.storeId,
    areaId: row.areaId,
    address: row.address,
    declaredValue: row.declaredValue,
    hasSecondPhone: row.recipientPhone2 !== null,
    description: row.description,
    notes: row.notes,
    internalNote: await internalNoteOf(tx, row.id),
    allowOpen: row.allowOpen,
    handling: parcelHandling(row),
    feePaid: paid.feePaid,
    trackingToken: summary.codAmount === null ? null : row.trackingToken,
    isLinkStopped: await isLinkStopped(tx, row.id),
    pricing: pricingOf(actor, row),
    events: events.map(
      ({ event, branchName }): ShipmentEvent => ({
        id: event.id,
        at: event.at.toISOString(),
        type: event.type,
        status: event.status,
        actorName: event.actorName,
        branchName,
        isCover: event.coverId !== null,
        reason: event.reason,
        note: event.note,
        place: placeOf(event),
        details: isHidden ? withoutAmount(event.details) : event.details,
      }),
    ),
    operations: await operationsOn(tx, operator, row),
    isLabelPrinted: row.status === "new" ? row.labelPrintedAt !== null : null,
    automatic: await waitingStep(tx, row),
    editable: editable(operator, row),
    splitFrom,
    parts: await partsOf(tx, row),
    siblings: (await siblingsOf(tx, row)).map(({ number, parcelNo, status }) => ({
      ...{ number, no: parcelNo ?? 0, status, title: STATUS_LABELS[status] },
    })),
    carrier: await carrierOf(tx, row),
    money: await moneyAnswer(tx, actor, row.id),
  };
}
