/** أجر المندوب الآن: رقمه هو، ثم فرعه، ثم الشركة. القاعدة نفسها في shared/courier-pay.ts */
import { deliveryPay, INITIAL_WORK_RULES, type PayLevel } from "@dahab/shared";
import { eq, isNull, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { onlyRow, type Tx } from "../../db/client.ts";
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
  return payOf(own, company);
}

type Rules = Pick<typeof workRules.$inferSelect, "rules" | "courierRates">;

function payOf(own: Rules | null | undefined, company: Rules | null | undefined) {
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

const companyRules = alias(workRules, "company_rules");

/** يُحسب مرة واحدة لحظة التسليم ويُحفظ معه، فتغيير الأرقام بعده لا يغيّر ما استحقه */
export async function commissionOf(
  tx: Tx,
  courierId: string,
  {
    currentBranchId,
    governorate,
    areaId,
  }: Pick<ShipmentRow, "currentBranchId" | "governorate" | "areaId">,
): Promise<number> {
  // كل مستوى اختياري وفريد. نبدأ بصف ثابت حتى عند غياب الإعدادات كلها، ضمن صلاحيات القارئ.
  const pay = onlyRow(
    await tx
      .select({
        commission: courierSetups.commission,
        rates: courierSetups.rates,
        branch: { rules: workRules.rules, courierRates: workRules.courierRates },
        company: { rules: companyRules.rules, courierRates: companyRules.courierRates },
        isCenter: areas.isCenter,
      })
      .from(sql`(select 1) one`)
      .leftJoin(courierSetups, eq(courierSetups.courierId, courierId))
      .leftJoin(workRules, eq(workRules.branchId, currentBranchId))
      .leftJoin(companyRules, isNull(companyRules.branchId))
      .leftJoin(areas, areaId === null ? sql`false` : eq(areas.id, areaId)),
  );
  const own = { commission: pay.commission, rates: pay.rates ?? [] };
  const { levels } = payOf(pay.branch, pay.company);
  return deliveryPay([own, ...levels], { governorate, isCenter: pay.isCenter });
}

/** عن كل شحنة استلمها من تاجر */
export const pickupPayOf = async (tx: Tx, courierId: string, branchId: number): Promise<number> =>
  (await ownPay(tx, courierId))?.pickupPay ?? (await branchPay(tx, branchId)).pickup;
