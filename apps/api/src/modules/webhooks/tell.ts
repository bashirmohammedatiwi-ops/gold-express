/** ما نخبر به نظام التاجر عن شحنته. غيرها تخبر عنه القاعدة: انظر 0056 */
import {
  type ApiEventShipment,
  type ApiEventType,
  type ApiShipment,
  DELIVERED_STATUSES,
  type InOrder,
  type KeyMode,
  ownState,
  parcelOf,
  reasonShown,
  type ShipmentEventType,
  type Status,
} from "@dahab/shared";
import { eq, sql } from "drizzle-orm";
import type { Tx } from "../../db/client.ts";
import { shipments } from "../../db/schema/index.ts";
import type { ShipmentHappening, ShipmentListener } from "../../lib/events.ts";
import type { ShipmentRow } from "../shipments/shipment-row.ts";
import { type DoorFacts, doorFactsOf } from "./door-facts.ts";

interface Told {
  merchantId: number;
  storeId: number | null;
  mode: KeyMode;
}
/** يُكتب مع التغيير نفسه، فلا يصل خبر عن شيء لم يُحفظ. ومن لا مفتاح له لا يُكتب له شيء */
export const tellMerchant = async (
  tx: Tx,
  { merchantId, storeId, mode }: Told,
  type: ApiEventType,
  data: Record<string, unknown>,
): Promise<void> => {
  await tx.execute(sql`select tell_merchant(
    ${merchantId}, ${storeId}, ${mode}, ${type}, ${JSON.stringify(data)}::jsonb)`);
};

const isReturning = (row: ShipmentRow): boolean =>
  row.direction === "return" || row.returnDecidedAt !== null;
const isDelivered = ({ status }: ShipmentRow): boolean =>
  (DELIVERED_STATUSES as readonly Status[]).includes(status);

/** مكانها في طلب من عدة طرود، بأسماء الواجهة */
export function orderOf(row: InOrder): ApiShipment["order"] {
  const place = parcelOf(row);
  return place && { number: place.order, parcel: place.no, parcels: place.of };
}

/** نهاية الشحنة، بأي طريق وصلت إليها */
const ENDS: Partial<Record<Status, ShipmentEventType>> = {
  delivered: "shipment.delivered",
  partially_delivered: "shipment.partially_delivered",
  returned: "shipment.returned",
  lost: "shipment.lost",
  cancelled: "shipment.cancelled",
};

/** خبر واحد لكل حركة، وهو أهم ما فيها. null لما هو بيننا، كالنقل بين المخازن */
export function newsOf({ type, before, after }: ShipmentHappening): ShipmentEventType | null {
  // أنشأها التاجر بنفسه، أو رجعت مع المندوب من شحنة أخذ الزبون بعضها
  if (before === null) return type === "split" ? "shipment.returning" : null;
  const isMoved = before.status !== after.status;
  if (isMoved && ENDS[after.status]) return ENDS[after.status] ?? null;
  if (before.status === "lost" && isMoved) return "shipment.found";
  if (isDelivered(before) && isMoved) return "shipment.delivery_cancelled";
  if (isReturning(after)) return isReturning(before) ? null : "shipment.returning";
  if (before.status === "new" && isMoved) return "shipment.picked_up";
  if (type === "fail_attempt") return "shipment.failed";
  if (after.postponedTo !== null && after.postponedTo !== before.postponedTo) {
    return "shipment.postponed";
  }
  if (isMoved && after.status === "out_for_delivery") return "shipment.out_for_delivery";
  if (isMoved && after.status === "at_warehouse" && before.status !== "out_for_delivery") {
    const isThere = after.currentBranchId === after.destinationBranchId;
    return isThere ? "shipment.arrived" : null;
  }
  return CHANGING.some((field) => before[field] !== after[field]) ? "shipment.updated" : null;
}
const CHANGING = [
  "codAmount",
  "recipientPhone",
  "recipientPhone2",
  "address",
  "areaId",
] as const satisfies readonly (keyof ShipmentRow)[];

export const tellAboutShipment =
  (apiOrigin: string): ShipmentListener =>
  async (tx, happening) => {
    const type = newsOf(happening);
    if (type === null) return;
    const { after } = happening;
    const { merchantId, storeId } = after;
    const atDoor = await doorFactsOf(tx, [after], apiOrigin);
    await tellMerchant(tx, { merchantId, storeId, mode: "live" }, type, {
      ...{ ...eventShipment(after), ...atDoor(after) },
      part_of: after.splitFromId === null ? null : await numberOf(tx, after.splitFromId),
    } satisfies ApiEventShipment);
  };

const eventShipment = (row: ShipmentRow): Omit<ApiEventShipment, "part_of" | keyof DoorFacts> => {
  const failure = row.attemptFailedAt && row.failureReason;
  return {
    number: row.number,
    reference: row.reference,
    order: orderOf(row),
    store_id: row.storeId,
    status: row.status,
    status_text: ownState({
      ...{ status: row.status, direction: row.direction, need: null, failureReason: failure },
      reasonText: row.reasonText,
      returnDecided: row.returnDecidedAt !== null,
      isPostponed: row.postponedTo !== null,
    }).title,
    is_returning: isReturning(row),
    cod_amount: row.codAmount,
    failure_reason: failure,
    failure_text: failure && reasonShown(row),
    postponed_to: row.postponedTo,
  };
};

async function numberOf(tx: Tx, id: number): Promise<string | null> {
  const where = eq(shipments.id, id);
  const [row] = await tx.select({ number: shipments.number }).from(shipments).where(where);
  return row?.number ?? null;
}
