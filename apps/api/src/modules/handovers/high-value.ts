/** ما قيمته عالية لا نستلمه من تاجر قبل أن يوافق المدير على قيمته كما هي الآن */
import { can, formatMoney, type Priced, shipmentValue, valueToApprove } from "@dahab/shared";
import { and, eq, gte } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { pickupChecks } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { AppError } from "../../lib/errors.ts";
import { workplaceOf } from "../../lib/workplace.ts";
import type { ShipmentRow } from "../shipments/shipment-row.ts";
import { answerCheck, type CheckRow, openCheck } from "./check-rows.ts";
import {
  assertBelongs,
  courierOf,
  type HandoverFile,
  hasOpenItem,
  lockItems,
  takeOut,
} from "./handover-items.ts";

/** باب العدد الواحد: لا تدخله قيمة عالية لم يوافق عليها المدير، من أي طريق جاءت */
export async function waitsForManager(
  tx: Tx,
  courier: Actor,
  file: HandoverFile,
  row: ShipmentRow,
): Promise<boolean> {
  const open = await openCheck(tx, row.id);
  const value = await unapprovedValue(tx, file, row);
  if (value === null) {
    // خفّض التاجر قيمتها، فلم يبق ما يُسأل عنه المدير
    if (open) await answerCheck(tx, open.id, "lowered", { id: courier.id, name: courier.fullName });
    return false;
  }
  if (open) {
    if (open.photo) {
      const name = row.recipientName ?? row.number;
      const message = `${name}: ننتظر موافقة المدير، لا تأخذها قبلها`;
      throw new AppError(409, "waits_for_manager", message);
    }
    return true;
  }
  if (await wasRefused(tx, file.id, row.id)) {
    throw new AppError(409, "manager_refused", "لم يوافق المدير على استلامها. اتركها عند التاجر");
  }
  await assertBelongs(tx, courier, file, row);
  if (await hasOpenItem(tx, row.id)) return false;
  await tx.insert(pickupChecks).values({
    ...{ handoverId: file.id, shipmentId: row.id, kind: "value", value },
    ...{ askedBy: courier.id, askedByName: courier.fullName },
  });
  return true;
}

async function unapprovedValue(
  tx: Tx,
  { branchId }: Pick<HandoverFile, "branchId">,
  row: ShipmentRow,
): Promise<number | null> {
  const { rules } = await workplaceOf(tx, branchId);
  const value = valueToApprove(row, rules);
  return value === null || (await isApproved(tx, row.id, value)) ? null : value;
}

/**
 * قبل أن يُرسل العدد وقبل أن يُؤكد: ما رفع التاجر قيمته بعد مسحه يخرج منه وينتظر المدير.
 * يعيد أرقامها، والشحنات مقفلة.
 */
export async function holdRaised(tx: Tx, file: HandoverFile): Promise<string[]> {
  if (file.kind !== "pickup") return [];
  const held: string[] = [];
  for (const { row } of await lockItems(tx, file.id)) {
    if ((await unapprovedValue(tx, file, row)) === null) continue;
    await takeOut(tx, file.id, row.id);
    // ما رفضه المدير في هذا الكشف لا يُسأل عنه ثانية، ويبقى عند التاجر
    if (!(await wasRefused(tx, file.id, row.id))) {
      await waitsForManager(tx, await courierOf(tx, file), file, row);
    }
    held.push(row.number);
  }
  return held;
}

/** أرقام ما لم نستلمه منها، ولن نستلمه حتى يوافق المدير على قيمته */
export const waitingApproval = (tx: Tx, rows: readonly ShipmentRow[]): Promise<Set<number>> =>
  elevated(tx, async () => {
    const waiting = new Set<number>();
    const fresh = rows.filter(({ status }) => status === "new");
    // أرقام العمل تُقرأ مرة لكل فرع، لا لكل شحنة في القائمة
    for (const branchId of new Set(fresh.map(({ originBranchId }) => originBranchId))) {
      const { rules } = await workplaceOf(tx, branchId);
      for (const row of fresh.filter(({ originBranchId }) => originBranchId === branchId)) {
        const value = valueToApprove(row, rules);
        if (value !== null && !(await isApproved(tx, row.id, value))) waiting.add(row.id);
      }
    }
    return waiting;
  });

/** وافق المدير على هذه القيمة أو أكثر. إذا رفعها التاجر بعدها يُسأل من جديد */
const isApproved = async (tx: Tx, shipmentId: number, value: number): Promise<boolean> =>
  (await tx.$count(
    pickupChecks,
    and(
      eq(pickupChecks.shipmentId, shipmentId),
      eq(pickupChecks.kind, "value"),
      eq(pickupChecks.answer, "agreed"),
      gte(pickupChecks.value, value),
    ),
  )) > 0;

/** جلبها التاجر إلى المخزن، فلا كشف لها: يُدخلها المدير نفسه، أو ما وافق عليه من قبل */
export async function assertMayReceive(tx: Tx, actor: Actor, row: ShipmentRow): Promise<void> {
  if (can(actor, "pickups.approve")) return;
  const value = await elevated(tx, () =>
    unapprovedValue(tx, { branchId: row.currentBranchId }, row),
  );
  if (value === null) return;
  throw new AppError(409, "needs_manager", `قيمتها ${formatMoney(value)}. يُدخلها مدير الفرع بنفسه`);
}

const wasRefused = async (tx: Tx, handoverId: number, shipmentId: number): Promise<boolean> =>
  (await tx.$count(
    pickupChecks,
    and(
      eq(pickupChecks.handoverId, handoverId),
      eq(pickupChecks.shipmentId, shipmentId),
      eq(pickupChecks.answer, "refused"),
    ),
  )) > 0;

/** المدير يوافق على القيمة التي رآها، وهي قيمتها الآن. تُكتب مع جوابه */
export async function assertValueSeen(
  tx: Tx,
  check: CheckRow,
  row: ShipmentRow,
  seen: number,
): Promise<void> {
  const value = shipmentValue(row);
  if (value !== seen) {
    const message = `صارت قيمتها ${formatMoney(value)}. راجعها ثم قرّر`;
    throw new AppError(409, "value_changed", message);
  }
  await tx.update(pickupChecks).set({ value }).where(eq(pickupChecks.id, check.id));
}

/** ما لم يُجب عنه تتبع قيمته الشحنة، وما أُجيب عنه تبقى قيمته يوم الجواب */
export const valueNow = (check: CheckRow, priced: Priced): number | null =>
  check.kind === "value" && check.isOpen ? shipmentValue(priced) : check.value;
