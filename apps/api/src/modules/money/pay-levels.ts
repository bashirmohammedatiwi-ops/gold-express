/** أجر المندوب الآن: رقمه هو، ثم فرعه، ثم الشركة. القاعدة نفسها في shared/courier-pay.ts */
import { deliveryPay, INITIAL_WORK_RULES, type PayLevel } from "@dahab/shared";
import { eq, isNull, or } from "drizzle-orm";
import type { Tx } from "../../db/client.ts";
import { areas, courierSetups, workRules } from "../../db/schema/index.ts";
import type { ShipmentRow } from "../shipments/shipment-row.ts";

/** الفرع ثم الشركة ثم القيمة الأولية */
export async function branchPay(tx: Tx, branchId: number) {
  const rows = await tx
    .select()
    .from(workRules)
    .where(or(isNull(workRules.branchId), eq(workRules.branchId, branchId)));
  const own = rows.find((row) => row.branchId === branchId);
  const company = rows.find((row) => row.branchId === null);
  const levels: PayLevel[] = [own, company].map((row) => ({
    commission: row?.rules.courierCommission,
    rates: row?.courierRates,
  }));
  const pickup = own?.rules.pickupPay ?? company?.rules.pickupPay ?? INITIAL_WORK_RULES.pickupPay;
  return {
    levels: [...levels, { commission: INITIAL_WORK_RULES.courierCommission }],
    pickup,
  };
}

const ownPay = async (tx: Tx, courierId: string) => {
  const [own] = await tx.select().from(courierSetups).where(eq(courierSetups.courierId, courierId));
  return own;
};

/** يُحسب مرة واحدة لحظة التسليم ويُحفظ معه، فتغيير الأرقام بعده لا يغيّر ما استحقه */
export async function commissionOf(
  tx: Tx,
  courierId: string,
  { currentBranchId, governorate, areaId }: ShipmentRow,
): Promise<number> {
  const own = await ownPay(tx, courierId);
  const { levels } = await branchPay(tx, currentBranchId);
  const [area] =
    areaId === null
      ? []
      : await tx.select({ isCenter: areas.isCenter }).from(areas).where(eq(areas.id, areaId));
  return deliveryPay([own ?? {}, ...levels], { governorate, isCenter: area?.isCenter ?? null });
}

/** عن كل شحنة استلمها من تاجر */
export const pickupPayOf = async (tx: Tx, courierId: string, branchId: number): Promise<number> =>
  (await ownPay(tx, courierId))?.pickupPay ?? (await branchPay(tx, branchId)).pickup;
