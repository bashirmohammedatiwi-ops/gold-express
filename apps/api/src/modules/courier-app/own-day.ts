/** يوم المندوب كما يحمله هاتفه: كل ما بعهدته وما يحتاجه عند كل باب */
import {
  backText,
  type CourierAppDay,
  type CourierStop,
  commissionNow,
  emergencyPhoneOf,
  isDueToday,
  mustReturn,
  parcelHandling,
  parcelOf,
  postponeUntil,
  type StopState,
  shipmentValue,
} from "@dahab/shared";
import { and, count, desc, eq, gte, inArray, isNotNull, isNull } from "drizzle-orm";
import { elevated, onlyRow, type Tx } from "../../db/client.ts";
import {
  amountRequests,
  branches,
  cashClosings,
  merchantDues,
  shipmentChanges,
  shipments,
  trackingLinks,
} from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { balance } from "../../lib/ledger.ts";
import { isLate } from "../amounts/amount-file.ts";
import { agreedBacks, comesBackOf } from "../amounts/comes-back.ts";
import { approvalKeyOf } from "../amounts/offline-approval.ts";
import { commissionAtClosing } from "../cash/closing-steps.ts";
import { viewClosing } from "../cash/closing-view.ts";
import {
  type CourierAtWork,
  courierNow,
  type HeldRow,
  heldBy,
  heldOf,
  isListed,
  isOffered,
  isShown,
  viewHeld,
} from "../courier-days/held.ts";
import { takenBy, takenFor } from "../courier-days/main-courier.ts";
import { reportsOf } from "../courier-reports/reports.service.ts";
import { proofsOf } from "../delivery-proof/proof.ts";
import { errandsOf } from "../handovers/courier-work.ts";
import { hasResult, type ShipmentRow } from "../shipments/shipment-row.ts";

const NO_PROOF = { need: "none", code: null } as const;

type ByShipment<T> = Map<number, T[]>;

export async function viewOwnDay(
  tx: Tx,
  actor: Actor,
  { secret, trackingBase }: { secret: Buffer; trackingBase: string },
): Promise<CourierAppDay> {
  // قبل القراءة: ما يتغير أثناءها يُعد مما لم يصل الهاتف
  const at = new Date();
  const courier = await courierNow(tx, actor.id);
  const { day, place } = courier;
  const { missing = [], here: rows = [] } = Object.groupBy(
    await heldBy(tx, eq(shipments.holderUserId, actor.id)),
    ({ row, isMissing }) => (isMissing && !isShown(row, courier) ? "missing" : "here"),
  );
  const ids = rows.map(({ row }) => row.id);
  const changes = await changesOf(tx, ids);
  const asked = await askedAmountsOf(tx, actor, ids);
  const backs = await agreedBacks(tx, ids);
  const proofs = await proofsOf(
    tx,
    rows.map(({ row }) => row),
    place.rules,
  );
  const owed = await balance(tx, "courier_cash", { userId: courier.id });
  // ما قبضه لمندوبه الرئيسي ليس عليه، لكنه في جيبه
  const cashForMain = await takenFor(tx, courier.id);
  const offered = day?.closedAt ? [] : rows.filter(({ row }) => isOffered(row, courier));
  const fresh = offered.filter(({ row }) => isListed(row, courier)).length;
  const places = await customerPlacesOf(tx, ids);
  const stops = rows.map((held) => ({
    ...stopOf(held, courier),
    customerPlace: places.get(held.row.id) ?? null,
    trackingUrl: `${trackingBase}${held.row.trackingToken}`,
    proof: proofs.get(held.row.id) ?? NO_PROOF,
    changes: (changes.get(held.row.id) ?? []).map(viewChange),
    back: viewBack(backs.get(held.row.id)),
    askedAmount: viewAsked(held.row, asked.get(held.row.id)?.[0]),
  }));
  return {
    at: at.toISOString(),
    courierId: courier.id,
    approvalKey: approvalKeyOf(courier.id, secret),
    courierName: courier.fullName,
    ...(await branchOf(tx, courier.branchId)),
    day: place.today,
    state: stateOfDay(day),
    offer: {
      fresh,
      kept: offered.length - fresh,
      amount: offered.reduce((sum, { row }) => sum + row.codAmount, 0),
    },
    delivered: day ? await deliveredSince(tx, courier.id, day.startedAt) : 0,
    cash: owed + cashForMain,
    cashForMain,
    commission: commissionNow(owed, await commissionAtClosing(tx, courier.id)),
    maxVisits: place.rules.maxVisits,
    highValueFrom: place.rules.proofFrom,
    stops,
    missing: missing.map(({ row: { number, recipientName } }) => ({ number, recipientName })),
    cashClosing: await cashClosingOf(tx, actor, day),
    errands: await errandsOf(tx, courier.id, place.today),
    reports: await reportsOf(tx, courier),
  };
}

export const stateOfDay = (day: CourierAtWork["day"]): CourierAppDay["state"] =>
  day?.closedAt ? "closed" : day?.acceptedAt ? "working" : "not_started";

function stateOf(row: ShipmentRow, courier: CourierAtWork): StopState {
  if (courier.day?.closedAt) return isDueToday(heldOf(row), courier.place) ? "visited" : "later";
  if (row.returnDecidedAt || row.direction === "return") return "returning";
  if (isOffered(row, courier)) return "offered";
  if (hasResult(row)) return row.postponedTo && !isListed(row, courier) ? "later" : "visited";
  return "to_visit";
}

/** ما يُقرأ لكل شحناته معاً */
type Around = "proof" | "changes" | "askedAmount" | "back" | "customerPlace" | "trackingUrl";

function stopOf(held: HeldRow, courier: CourierAtWork): Omit<CourierStop, Around> {
  const { row, areaName } = held;
  const { dayNumber, needs, isKept, isShown } = viewHeld(held, courier);
  const state = stateOf(row, courier);
  return {
    number: row.number,
    otherNumbers: [row.oldNumber, row.reference].filter((one) => one !== null),
    state,
    merchantName: row.merchantName,
    storeName: row.storeName,
    recipientName: row.recipientName,
    phone: row.recipientPhone,
    phone2: row.recipientPhone2,
    governorate: row.governorate,
    areaName,
    address: row.address,
    notes: row.notes,
    description: row.description,
    pieces: row.pieces,
    parcel: parcelOf(row),
    allowOpen: row.allowOpen,
    handling: parcelHandling(row),
    codAmount: row.codAmount,
    feeIfRefused: row.direction === "forward" && row.fee ? row.fee : null,
    value: shipmentValue(row),
    // ما بقي من يوم سابق ولم يوافق عليه بعد تبدأ زيارته بموافقته
    visit: row.attempts + (state === "offered" && !isListed(row, courier) ? 1 : 0),
    isFromBefore: dayNumber > 1,
    dayNumber,
    failureReason: row.failureReason,
    reasonText: row.reasonText,
    postponedTo: row.postponedTo,
    postponeUntil: postponeUntil(row, courier.place),
    needs,
    isShown: isKept || isShown,
    returnReason: hasResult(row) ? mustReturn(heldOf(row), courier, courier.place) : null,
  };
}

async function customerPlacesOf(tx: Tx, ids: number[]) {
  const rows = await elevated(tx, () =>
    tx
      .select()
      .from(trackingLinks)
      .where(and(inArray(trackingLinks.shipmentId, ids), isNotNull(trackingLinks.placedAt))),
  );
  return new Map(
    rows.map(({ shipmentId, lat, lng, accuracy }) => [
      shipmentId,
      lat === null || lng === null || accuracy === null ? null : { lat, lng, accuracy },
    ]),
  );
}

/** ما ينتظر جوابه هو. ما ينتظر المتابعة يصله عندما يُنفذ */
async function changesOf(tx: Tx, ids: number[]) {
  if (ids.length === 0) return new Map() as ByShipment<typeof shipmentChanges.$inferSelect>;
  const rows = await tx
    .select()
    .from(shipmentChanges)
    .where(and(inArray(shipmentChanges.shipmentId, ids), eq(shipmentChanges.status, "waiting")))
    .orderBy(shipmentChanges.id);
  return Map.groupBy(rows, ({ shipmentId }) => shipmentId);
}

const viewChange = ({
  id,
  kind,
  before,
  after,
  dueAt,
}: typeof shipmentChanges.$inferSelect): CourierStop["changes"][number] => ({
  id,
  kind,
  before,
  after,
  dueAt: dueAt?.toISOString() ?? null,
});

/** الأحدث أولاً */
async function askedAmountsOf(tx: Tx, { id }: Actor, ids: number[]) {
  if (ids.length === 0) return new Map() as ByShipment<typeof amountRequests.$inferSelect>;
  const rows = await tx
    .select()
    .from(amountRequests)
    .where(and(inArray(amountRequests.shipmentId, ids), eq(amountRequests.askedBy, id)))
    .orderBy(desc(amountRequests.id));
  return Map.groupBy(rows, ({ shipmentId }) => shipmentId);
}

function viewBack(agreed: typeof amountRequests.$inferSelect | undefined): CourierStop["back"] {
  const back = agreed && comesBackOf(agreed);
  return back ? backText(back) : null;
}

/** طلب زيارة سابقة لا يخص هذه، إلا ما وافق عليه التاجر ولم نعد: يبقى أول ما يراه */
function viewAsked(
  { listedAt, codAmount }: ShipmentRow,
  request: typeof amountRequests.$inferSelect | undefined,
): CourierStop["askedAmount"] {
  if (!request) return null;
  const isPromised = request.status === "approved" && request.after === codAmount;
  if (!isPromised && listedAt && request.askedAt < listedAt) return null;
  return {
    kind: request.kind,
    amount: request.after,
    status: isLate(request) ? "expired" : request.status,
    dueAt: request.dueAt?.toISOString() ?? null,
  };
}

/** المفتوح الآن، أو آخر ما أُقفل في هذا اليوم */
async function cashClosingOf(
  tx: Tx,
  actor: Actor,
  day: CourierAtWork["day"],
): Promise<CourierAppDay["cashClosing"]> {
  const [last] = await tx
    .select({
      id: cashClosings.id,
      startedAt: cashClosings.startedAt,
      closedAt: cashClosings.closedAt,
    })
    .from(cashClosings)
    .where(eq(cashClosings.courierId, actor.id))
    .orderBy(desc(cashClosings.id))
    .limit(1);
  if (!last) return null;
  const isOfToday = day !== null && last.startedAt >= day.startedAt;
  return last.closedAt === null || isOfToday ? viewClosing(tx, actor, last.id) : null;
}

/** ما سلّمه بيده، لا ما كُتب عليه مما سلّمه من تحته */
export async function deliveredSince(tx: Tx, courierId: string, since: Date): Promise<number> {
  const { delivered } = onlyRow(
    await elevated(tx, () =>
      tx
        .select({ delivered: count() })
        .from(merchantDues)
        .where(
          and(
            takenBy(courierId),
            eq(merchantDues.kind, "delivery"),
            isNull(merchantDues.voidAt),
            gte(merchantDues.at, since),
          ),
        ),
    ),
  );
  return delivered;
}

async function branchOf(tx: Tx, id: number) {
  const { name, phone, emergencyPhone, governorate } = onlyRow(
    await tx.select().from(branches).where(eq(branches.id, id)),
  );
  return {
    branchName: name,
    branchPhone: phone,
    emergencyPhone: emergencyPhone ?? emergencyPhoneOf(governorate),
  };
}
