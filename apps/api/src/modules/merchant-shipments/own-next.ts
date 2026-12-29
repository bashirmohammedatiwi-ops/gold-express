/** أين الطلب الآن بكلمة التاجر، وما يفعله به هذا الموظف بعدها */
import {
  OWN_PLACES,
  type OwnNeed,
  type OwnShipmentSummary,
  ownNext,
  ownPlace,
} from "@dahab/shared";
import { sql } from "drizzle-orm";
import { shipments } from "../../db/schema/index.ts";
import type { Member } from "../../lib/member.ts";
import type { ShipmentRow } from "../shipments/shipment-row.ts";

/** ما لا يقوله صف الشحنة وحده. كلاهما من فهرس، لشحنات الصفحة وحدها */
export const NEXT_FACTS = {
  /** حال كشف العد الذي هي فيه الآن */
  count: sql<"counting" | "confirming" | null>`(select h.status from handover_items i
    join handovers h on h.id = i.handover_id
    where i.shipment_id = "shipments"."id" and i.is_open)`,
  isPickupAsked: sql<boolean>`(${shipments.status} = 'new' and exists (select 1 from pickups p
    where p.merchant_id = "shipments"."merchant_id" and p.ended_at is null
      and coalesce(p.store_id, 0) = coalesce("shipments"."store_id", 0)))`,
};
interface Facts {
  count: "counting" | "confirming" | null;
  isPickupAsked: boolean;
  need: OwnNeed | null;
}

type Placed = Pick<OwnShipmentSummary, "place" | "placeText" | "next" | "isHeldBack" | "isPrinted">;
export function placedOf(
  member: Member,
  row: ShipmentRow,
  { count, isPickupAsked, need }: Facts,
): Placed {
  const about = {
    status: row.status,
    direction: row.direction,
    returnDecided: row.returnDecidedAt !== null,
    isHeldBack: isHeldBack(row),
    isPrinted: row.status === "new" && row.labelPrintedAt !== null,
  };
  const place = ownPlace(about);
  const isAtOrigin = row.status === "at_warehouse" && row.currentBranchId === row.originBranchId;
  return {
    place,
    placeText: OWN_PLACES[place],
    next: ownNext(
      {
        ...{ ...about, need, isPickupAsked },
        waitsForConfirm: count === "confirming",
        isInCount: count !== null,
        isReadyToCollect: isAtOrigin && row.direction === "return",
      },
      member,
    ),
    isHeldBack: about.isHeldBack,
    isPrinted: about.isPrinted,
  };
}

/** بعد أن نستلمها لا معنى لإبقائها عنده، ولو سلّمها قبل أن يعيدها في تطبيقه */
export const isHeldBack = (row: Pick<ShipmentRow, "status" | "heldBackAt">): boolean =>
  row.status === "new" && row.heldBackAt !== null;
