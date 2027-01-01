import type { Tx } from "../../db/client.ts";
import { AppError } from "../../lib/errors.ts";
import { openChangesOf } from "../changes/change-file.ts";
import type { ShipmentRow } from "../shipments/shipment-row.ts";
import { isFromCarrier, OVER_CEILING, PASSED_ONE } from "./carrier-choice.ts";
import { type CarrierRecord, parcelOf } from "./carrier-file.ts";

type Refusal =
  | "elsewhere"
  | "in_bag"
  | "returning"
  | "needs_area"
  | "carriers_own"
  | "passed_one"
  | "not_covered"
  | "over_ceiling"
  | "already_listed"
  | "change_open";
const REFUSALS: Record<Refusal, string> = {
  elsewhere: "ليست في مخزن هذا الفرع الآن",
  in_bag: "داخل كيس. أخرجها منه أولاً",
  returning: "راجعة إلى تاجرها",
  needs_area: "حدد منطقتها أولاً",
  carriers_own: "أرسلتها إلينا شركة توصيل، فلا تُحول إلى شركة أخرى",
  passed_one: PASSED_ONE,
  not_covered: "الشركة لا توصل إلى محافظتها",
  over_ceiling: OVER_CEILING,
  already_listed: "مسحتها قبل قليل",
  change_open: "فيها طلب تغيير لم ينتهِ. أكده أولاً",
};
export const refuse = (code: Refusal) => new AppError(409, code, REFUSALS[code]);

export async function assertMayGo(
  tx: Tx,
  carrier: CarrierRecord,
  branchId: number,
  row: ShipmentRow,
): Promise<void> {
  const past = await parcelOf(tx, row.id);
  if (past?.status === "listed" && past.carrierId === carrier.merchantId) {
    throw refuse("already_listed");
  }
  if (past) throw refuse("passed_one");
  if (row.status !== "at_warehouse" || row.currentBranchId !== branchId) throw refuse("elsewhere");
  if (row.bagId !== null) throw refuse("in_bag");
  if (row.direction === "return") throw refuse("returning");
  if (row.areaId === null) throw refuse("needs_area");
  if (await isFromCarrier(tx, row.merchantId)) throw refuse("carriers_own");
  if ((await openChangesOf(tx, row.id)).length > 0) throw refuse("change_open");
}
