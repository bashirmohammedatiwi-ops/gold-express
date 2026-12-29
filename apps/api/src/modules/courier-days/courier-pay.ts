/** أجر المندوب وحد نقده: عن كل تسليم أو استلام أو براتب، ومتى يأخذ عمولته، وكم يحمل. من يوزع الشحنات لا يحدد الأجور */
import { type CourierPay, type courierPayBody, ratesNow, ratesText } from "@dahab/shared";
import { eq } from "drizzle-orm";
import type { z } from "zod";
import { type Db, onlyRow } from "../../db/client.ts";
import { courierSetups } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { invalidField } from "../../lib/errors.ts";
import { workplaceOf } from "../../lib/workplace.ts";
import { branchPay } from "../money/pay-levels.ts";
import { courierInScope } from "./couriers.service.ts";

export const courierPay = (db: Db, actor: Actor, courierId: string): Promise<CourierPay> =>
  db.asActor(actor, async (tx) => {
    const { branchId } = await courierInScope(tx, actor, courierId);
    const [own] = await tx
      .select()
      .from(courierSetups)
      .where(eq(courierSetups.courierId, courierId));
    const { rules } = await workplaceOf(tx, branchId);
    const { levels, pickup } = await branchPay(tx, branchId);
    return {
      commission: own?.commission ?? null,
      takesAtClosing: own?.takesCommissionAtClosing ?? true,
      branchCommission: rules.courierCommission,
      rates: own?.rates ?? [],
      branchRates: ratesNow(levels),
      pickupPay: own?.pickupPay ?? null,
      branchPickupPay: pickup,
      salary: own?.salary ?? null,
      cashLimit: own?.cashLimit ?? null,
      branchCashLimit: rules.courierCashLimit,
    };
  });

/** يسري على ما يُسلَّم ويُستلم بعده. ما قبله بأجره وقتها */
export const setCourierPay = (
  db: Db,
  actor: Actor,
  courierId: string,
  { takesAtClosing, ...input }: z.output<typeof courierPayBody>,
  meta: RequestMeta,
): Promise<void> =>
  db.asActor(actor, async (tx) => {
    const courier = await courierInScope(tx, actor, courierId);
    const [before] = await tx
      .select()
      .from(courierSetups)
      .where(eq(courierSetups.courierId, courierId))
      .for("update");
    const { rules } = await workplaceOf(tx, courier.branchId);
    if (input.cashLimit !== null && input.cashLimit > rules.courierCashLimit) {
      throw invalidField("cashLimit", "لا يزيد عن حد الفرع. غيّره من أرقام العمل");
    }
    const pay = { ...input, takesCommissionAtClosing: takesAtClosing };
    const after = onlyRow(
      await tx
        .insert(courierSetups)
        .values({ courierId, ...pay })
        .onConflictDoUpdate({ target: courierSetups.courierId, set: pay })
        .returning(),
    );
    await writeAudit(tx, meta, {
      actor,
      action: "courier.pay",
      entity: { id: courierId, label: courier.fullName },
      branchId: courier.branchId,
      before: before ? described(before) : null,
      after: described(after),
    });
  });

const described = (setup: typeof courierSetups.$inferSelect) => ({
  commission: setup.commission,
  courierRates: ratesText(setup.rates),
  pickupPay: setup.pickupPay,
  salary: setup.salary,
  takesAtClosing: setup.takesCommissionAtClosing,
  cashLimit: setup.cashLimit,
});
