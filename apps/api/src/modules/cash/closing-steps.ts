/** بداية الإقفال ونهايته: حجز شحناته، ثم كتابة قيوده وفتح قضية بما بقي من فرق */
import { closingEntries, commissionNow } from "@dahab/shared";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { elevated, onlyRow, type Tx } from "../../db/client.ts";
import { cashClosings, courierSetups, merchantDues } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { AppError } from "../../lib/errors.ts";
import { balance, postEntry } from "../../lib/ledger.ts";
import { closeAbsence, closeLostCash, openCashCase } from "../cases/cash-cases.ts";
import { holdCourier, holdDesk } from "../courier-days/duty.ts";
import type { CourierAtWork } from "../courier-days/held.ts";
import { teamStillOut } from "../courier-days/main-courier.ts";
import { type ClosingRecord, expectedOf } from "./closing-view.ts";

interface Ending {
  counted: number;
  /** من حضر إذا بقي فرق. null إذا تطابق العدّ أو وافق المندوب */
  witness: Actor | null;
  note: string | null;
}

export const openClosing = async (
  tx: Tx,
  courierId: string,
): Promise<ClosingRecord | undefined> => {
  const [row] = await tx
    .select()
    .from(cashClosings)
    .where(and(eq(cashClosings.courierId, courierId), isNull(cashClosings.closedAt)));
  return row;
};

/** يحجز شحنات هذا الإقفال، فما يُسلَّم بعده يدخل في القادم */
export async function startClosing(
  tx: Tx,
  actor: Actor,
  courier: CourierAtWork,
): Promise<ClosingRecord> {
  if (courier.day && !courier.day.closedAt) {
    throw new AppError(409, "day_open", "يؤكد المشرف شحناته أولاً، ثم يُعدّ نقده");
  }
  const [out] = await teamStillOut(tx, eq(courierSetups.mainCourierId, courier.id));
  if (out) {
    const text = `${out.courierName} تحته ولم ينتهِ يومه. ينتهي أولاً، فنقدهما يُعدّ معاً`;
    throw new AppError(409, "team_out", text);
  }
  return insertClosing(tx, actor, courier, await commissionAtClosing(tx, courier.id));
}

/** إقفال إداري لمن انقطع: بلا انتظار تأكيد شحناته، وعمولته تبقى مستحقة له */
export const startAbsentClosing = (tx: Tx, actor: Actor, courier: CourierAtWork) =>
  insertClosing(tx, actor, courier, 0);

async function insertClosing(
  tx: Tx,
  actor: Actor,
  courier: CourierAtWork,
  commission: number,
): Promise<ClosingRecord> {
  await holdDesk(tx, actor);
  return elevated(tx, async () => {
    const waiting = await tx
      .select({ id: merchantDues.id, cash: merchantDues.cash })
      .from(merchantDues)
      .where(
        and(
          eq(merchantDues.courierId, courier.id),
          isNull(merchantDues.cashAt),
          isNull(merchantDues.voidAt),
        ),
      )
      .for("update");
    if (waiting.length === 0) {
      const { main } = courier;
      const text = main ? `ما يقبضه على ${main.name}، ويُعدّ معه` : "لا نقد عليه";
      throw new AppError(409, "no_cash", text);
    }
    const owed = waiting.reduce((sum, { cash }) => sum + cash, 0);
    const closing = onlyRow(
      await tx
        .insert(cashClosings)
        .values({
          courierId: courier.id,
          courierName: courier.fullName,
          branchId: courier.branchId,
          cashierId: actor.id,
          cashierName: actor.fullName,
          owed,
          shipments: waiting.length,
          commission: commissionNow(owed, commission),
        })
        .returning(),
    );
    await tx
      .update(merchantDues)
      .set({ closingId: closing.id })
      .where(
        inArray(
          merchantDues.id,
          waiting.map(({ id }) => id),
        ),
      );
    return closing;
  });
}

/** ما يأخذه من عمولته من نقده الآن. صفر لمن تُدفع له وحدها لاحقاً */
export async function commissionAtClosing(tx: Tx, courierId: string): Promise<number> {
  const [setup] = await tx
    .select({ takesAtClosing: courierSetups.takesCommissionAtClosing })
    .from(courierSetups)
    .where(eq(courierSetups.courierId, courierId));
  if (setup && !setup.takesAtClosing) return 0;
  return balance(tx, "courier_commission", { userId: courierId });
}

/** يكتب القيود، ويجعل حق تجار هذه الشحنات جاهزاً ولو نقص النقد، لأن النقص على موظفنا */
export async function endClosing(
  tx: Tx,
  actor: Actor,
  closing: ClosingRecord,
  { counted, witness, note }: Ending,
  meta: RequestMeta,
): Promise<void> {
  const now = new Date();
  const { id, courierId, branchId, owed, commission } = closing;
  const box = { branchId, userId: closing.cashierId };
  await holdCourier(tx, closing.cashierId);
  const entries = closingEntries({ courierId, branchId, box, owed, commission, counted });
  for (const entry of entries) {
    await postEntry(tx, { ...entry, at: now, branchId, actor, documentId: id });
  }
  const difference = counted - expectedOf(closing);
  await elevated(tx, async () => {
    await tx.update(merchantDues).set({ cashAt: now }).where(eq(merchantDues.closingId, id));
    await tx
      .update(cashClosings)
      .set({
        counted,
        closedAt: now,
        witnessId: witness?.id ?? null,
        witnessName: witness?.fullName ?? null,
        note,
      })
      .where(eq(cashClosings.id, id));
  });
  await openCashCase(tx, {
    subject: { closingId: id },
    branchId,
    difference,
    holder: { id: courierId, name: closing.courierName },
    actor,
    note: note ?? "فرق في استلام النقد",
  });
  await closeLostCash(tx, actor, courierId, difference < 0);
  await closeAbsence(tx, actor, courierId, "came_back");
  await writeAudit(tx, meta, {
    actor,
    action: "cash.courier_closed",
    entity: { id, label: closing.courierName },
    branchId,
    after: { counted, difference, cashier: closing.cashierName, note },
  });
}
