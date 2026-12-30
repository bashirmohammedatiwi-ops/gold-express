/**
 * مهمة المتابعة لشحنة واحدة: تفتحها الشحنة عندما تتعثر، وتغلقها عندما يزول سببها.
 * تُكتب كلها بصلاحية النظام: من يسجل فشل الزيارة مندوب، ولا يعمل في المتابعة.
 */
import {
  type CallParty,
  FOLLOW_UP_KINDS,
  type FollowUpKind,
  type FollowUpOutcome,
  followUpAfter,
  rankOf,
  shipmentValue,
} from "@dahab/shared";
import { and, eq, gte, inArray, isNull, type SQL, sql } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { followUps } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { AppError } from "../../lib/errors.ts";
import type { ShipmentHappening } from "../../lib/events.ts";
import { inBranches } from "../../lib/scope.ts";
import { workplaceOf } from "../../lib/workplace.ts";
import { planStep } from "../reasons/automatic-plan.ts";
import type { ShipmentRow } from "../shipments/shipment-row.ts";

export type FollowUpRow = typeof followUps.$inferSelect;
type Values = typeof followUps.$inferInsert;

export const heldBy = (actor: Actor, expectedHeldUntil?: string): SQL | undefined =>
  and(
    isNull(followUps.closedAt),
    inBranches(actor, followUps.branchId),
    eq(followUps.holderId, actor.id),
    expectedHeldUntil === undefined
      ? undefined
      : eq(followUps.heldUntil, new Date(expectedHeldUntil)),
    gte(followUps.heldUntil, sql`statement_timestamp()`),
  );

export const taskChanged = () =>
  new AppError(409, "task_changed", "تغيّرت المهمة أو انتهى حجزها. حدّث المتابعة");

export const NOT_HELD = { holderId: null, holderName: null, heldUntil: null } as const;

/** يقفلها. من يناديها أقفل الشحنة قبلها */
export async function openFollowUpOf(tx: Tx, shipmentId: number): Promise<FollowUpRow | null> {
  const [row] = await elevated(tx, () =>
    tx
      .select()
      .from(followUps)
      .where(and(eq(followUps.shipmentId, shipmentId), isNull(followUps.closedAt)))
      .for("update"),
  );
  return row ?? null;
}

export const saveFollowUp = (tx: Tx, id: number, values: Partial<Values>) =>
  elevated(tx, () => tx.update(followUps).set(values).where(eq(followUps.id, id)));

/** يفتح مهمة الشحنة، أو يجدد المفتوحة لسبب أحدث. تبقى مع من يعمل عليها الآن */
export async function needFollowUp(
  tx: Tx,
  row: ShipmentRow,
  kind: FollowUpKind,
  note: string | null = null,
  first: Partial<Pick<Values, "party" | "merchantDecides" | "nextAt">> = {},
): Promise<void> {
  const open = await openFollowUpOf(tx, row.id);
  if (open?.kind === "carrier_partial" && kind !== open.kind) {
    // سبب آخر لا يحل محل جواب التاجر، بل يعجّله
    const notes = [open.note, note].filter(Boolean).join("، ");
    return saveFollowUp(tx, open.id, { note: notes || null, nextAt: new Date() }).then(() => {});
  }
  const values = {
    kind,
    note,
    branchId: row.currentBranchId,
    rank: rankOf({ kind, attempts: row.attempts, unanswered: open?.unanswered ?? 0 }),
    party: "customer" as CallParty,
    merchantDecides: false,
    nextAt: new Date(),
    ...first,
  };
  if (open) await saveFollowUp(tx, open.id, values);
  else await elevated(tx, () => tx.insert(followUps).values({ ...values, shipmentId: row.id }));
}

/** مبلغ أقل ينتظر جواب التاجر لا ينهيه موعد ولا زيارة، بل جوابه أو تسليمها */
const USUAL = FOLLOW_UP_KINDS.filter((kind) => kind !== "carrier_partial");
const SETTLES_PART: readonly ShipmentHappening["type"][] = [
  "deliver",
  "force_deliver",
  "cancel",
  "declare_lost",
  "return_to_merchant",
];

export async function closeFollowUp(
  tx: Tx,
  shipmentId: number,
  outcome: FollowUpOutcome,
  closedBy: string | null,
  /** إذا كان ما حدث يكفي لأنواع منها فقط */
  kinds: readonly FollowUpKind[] = USUAL,
): Promise<void> {
  await elevated(tx, () =>
    tx
      .update(followUps)
      .set({ ...NOT_HELD, outcome, closedBy, closedAt: new Date() })
      .where(
        and(
          eq(followUps.shipmentId, shipmentId),
          isNull(followUps.closedAt),
          inArray(followUps.kind, [...kinds]),
        ),
      ),
  );
}

/** ما انتهى به سبب المتابعة */
const ENDS: Partial<Record<ShipmentHappening["type"], FollowUpOutcome>> = {
  postpone: "date",
  set_date: "date",
  confirm_return: "return",
  deliver: "delivered",
  force_deliver: "delivered",
  cancel: "stopped",
  declare_lost: "stopped",
  report_missing: "stopped",
  return_to_merchant: "stopped",
};

export async function followShipments(tx: Tx, happening: ShipmentHappening): Promise<void> {
  const { type, actor, after } = happening;
  const outcome = ENDS[type];
  if (outcome) {
    const kinds = SETTLES_PART.includes(type) ? FOLLOW_UP_KINDS : USUAL;
    return closeFollowUp(tx, after.id, outcome, actor?.id ?? null, kinds);
  }
  switch (type) {
    case "fail_attempt": {
      // رفضها ودفع أجرتها، فلا يُسأل مرة أخرى
      if (happening.feePaid) return closeFollowUp(tx, after.id, "return", actor?.id ?? null);
      const { rules } = await workplaceOf(tx, after.currentBranchId);
      const kind = followUpAfter(after, rules);
      // ما له عمل تلقائي لا يتصل به أحد حتى تنتهي محاولاته
      if (kind && !(await planStep(tx, after, kind))) await needFollowUp(tx, after, kind);
      else await closeFollowUp(tx, after.id, "stopped", actor?.id ?? null);
      return;
    }
    // زبون الشحنة الغالية يُتصل به قبل خروجها
    case "warehouse_in":
    case "arrive": {
      if (after.direction !== "forward" || after.currentBranchId !== after.destinationBranchId) {
        return;
      }
      const { rules } = await workplaceOf(tx, after.currentBranchId);
      if (shipmentValue(after) > rules.keepValue) await needFollowUp(tx, after, "high_value");
      return;
    }
    // وصل العنوان الذي كانت المهمة تسأل عنه
    case "change":
      if (happening.before?.address !== after.address) {
        await closeFollowUp(tx, after.id, "address", actor?.id ?? null, ["address"]);
      }
      return;
    default:
      return;
  }
}
