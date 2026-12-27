/** أجر المندوب وحد نقده: عن كل تسليم أو براتب، ومتى يأخذ عمولته، وكم يحمل. من يوزع الشحنات لا يحدد الأجور */
import type { CourierPay, courierPayBody } from "@dahab/shared";
import { eq } from "drizzle-orm";
import type { z } from "zod";
import type { Db } from "../../db/client.ts";
import { courierSetups } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { invalidField } from "../../lib/errors.ts";
import { workplaceOf } from "../../lib/workplace.ts";
import { courierInScope } from "./couriers.service.ts";

export const courierPay = (db: Db, actor: Actor, courierId: string): Promise<CourierPay> =>
  db.asActor(actor, async (tx) => {
    const { branchId } = await courierInScope(tx, actor, courierId);
    const [own] = await tx
      .select()
      .from(courierSetups)
      .where(eq(courierSetups.courierId, courierId));
    const { rules } = await workplaceOf(tx, branchId);
    return {
      commission: own?.commission ?? null,
      takesAtClosing: own?.takesCommissionAtClosing ?? true,
      branchCommission: rules.courierCommission,
      cashLimit: own?.cashLimit ?? null,
      branchCashLimit: rules.courierCashLimit,
    };
  });

/** يسري على ما يُسلَّم بعده. ما سُلّم قبله بأجره وقتها */
export const setCourierPay = (
  db: Db,
  actor: Actor,
  courierId: string,
  { commission, takesAtClosing, cashLimit }: z.output<typeof courierPayBody>,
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
    if (cashLimit !== null && cashLimit > rules.courierCashLimit) {
      throw invalidField("cashLimit", "لا يزيد عن حد الفرع. غيّره من أرقام العمل");
    }
    const pay = { commission, takesCommissionAtClosing: takesAtClosing, cashLimit };
    await tx
      .insert(courierSetups)
      .values({ courierId, ...pay })
      .onConflictDoUpdate({ target: courierSetups.courierId, set: pay });
    await writeAudit(tx, meta, {
      actor,
      action: "courier.pay",
      entity: { id: courierId, label: courier.fullName },
      branchId: courier.branchId,
      before: before
        ? {
            commission: before.commission,
            takesAtClosing: before.takesCommissionAtClosing,
            cashLimit: before.cashLimit,
          }
        : null,
      after: { commission, takesAtClosing, cashLimit },
    });
  });
