/** ما مسحه المندوب ووقف خارج عدده. يدخل العدد عندما يجيب التاجر عن تغليفه، أو المدير عن قيمته */
import { can, formatMoney, type PickupCheckAnswer, valueToApprove } from "@dahab/shared";
import { and, asc, eq, gte, isNull, or } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { areas, handovers, pickupChecks, shipments } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { AppError, notFound } from "../../lib/errors.ts";
import type { ShipmentHappening } from "../../lib/events.ts";
import { workplaceOf } from "../../lib/workplace.ts";
import { expectPhotos } from "../delivery-proof/shipment-photos.service.ts";
import { SHIPMENT_LOCK, type ShipmentRow } from "../shipments/shipment-row.ts";
import {
  addItem,
  assertBelongs,
  courierOf,
  type HandoverFile,
  hasOpenItem,
  removeItem,
  takeOut,
} from "./handover-items.ts";

export type CheckRow = typeof pickupChecks.$inferSelect;
interface Answerer {
  id?: string;
  memberId?: number;
  name: string | null;
}

const openOf = (shipmentId: number) =>
  and(eq(pickupChecks.shipmentId, shipmentId), eq(pickupChecks.isOpen, true));

const openCheck = async (tx: Tx, shipmentId: number): Promise<CheckRow | undefined> =>
  (await tx.select().from(pickupChecks).where(openOf(shipmentId)))[0];

/** تبقى خارج العدد في جواب واحد: وعد التاجر أن يعيد تغليفها */
export const answerCheck = (tx: Tx, id: number, answer: PickupCheckAnswer, by: Answerer) =>
  tx
    .update(pickupChecks)
    .set({
      ...{ answer, answeredAt: new Date(), isOpen: answer === "repacks" },
      ...{ answeredBy: by.id, answeredByMember: by.memberId, answeredByName: by.name },
    })
    .where(eq(pickupChecks.id, id));

/**
 * مسحة جديدة، والشحنة مقفلة. true: تبقى خارج العدد.
 * مسح ما وقف لضعف تغليفه يعني أن التاجر أعاد تغليفه والمندوب يراه الآن.
 */
export const standsAside = (
  tx: Tx,
  courier: Actor,
  file: HandoverFile,
  row: ShipmentRow,
): Promise<boolean> =>
  elevated(tx, async () => {
    const open = await openCheck(tx, row.id);
    if (open?.kind === "packing") {
      await answerCheck(tx, open.id, "repacked", { id: courier.id, name: courier.fullName });
    }
    const { rules } = await workplaceOf(tx, file.branchId);
    const value = valueToApprove(row, rules);
    if (value === null || (await isApproved(tx, row.id, value))) return false;
    if (open?.kind === "value") {
      if (open.photo) throw new AppError(409, "waits_for_manager", "ننتظر موافقة المدير عليها");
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
  const { rules } = await workplaceOf(tx, row.currentBranchId);
  const value = valueToApprove(row, rules);
  if (value === null || can(actor, "pickups.approve")) return;
  if (await elevated(tx, () => isApproved(tx, row.id, value))) return;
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

/** تغليفها ضعيف: تخرج من عدده، ومعها صورتها، ويسأل التاجر */
export async function askPacking(
  tx: Tx,
  courier: Actor,
  file: HandoverFile,
  row: ShipmentRow,
  photo: string,
): Promise<void> {
  const open = await elevated(tx, () => openCheck(tx, row.id));
  // انقطع الاتصال فأرسلها الهاتف مرتين
  if (open?.photo === photo) return;
  await takeOut(tx, file.id, row.id);
  await expectPhotos(tx, courier, row, [photo]);
  await elevated(tx, () =>
    tx.insert(pickupChecks).values({
      ...{ handoverId: file.id, shipmentId: row.id, kind: "packing", photo },
      ...{ askedBy: courier.id, askedByName: courier.fullName },
    }),
  );
}

/** صوّر ما فيها ووضع عليها الختم. من هنا تنتظر المدير */
export async function askManager(
  tx: Tx,
  courier: Actor,
  file: HandoverFile,
  row: ShipmentRow,
  { photo, seal }: { photo: string; seal: string },
): Promise<void> {
  const open = await elevated(tx, () => openCheck(tx, row.id));
  if (open?.kind !== "value" || open.handoverId !== file.id) throw notAside();
  if (open.photo) return;
  await expectPhotos(tx, courier, row, [photo]);
  const { rules } = await workplaceOf(tx, file.branchId);
  const value = valueToApprove(row, rules) ?? open.value;
  await elevated(tx, () =>
    tx.update(pickupChecks).set({ photo, seal, value }).where(eq(pickupChecks.id, open.id)),
  );
}

/** ما ينتظر جواباً من هذا النوع في كشف مفتوح. يقفل الكشف ثم الشحنة، كما يفعل المسح */
export async function lockWaiting(
  tx: Tx,
  id: number,
  kind: CheckRow["kind"],
): Promise<{ check: CheckRow; file: HandoverFile; row: ShipmentRow }> {
  const isIt = and(eq(pickupChecks.id, id), eq(pickupChecks.kind, kind));
  const [file] = await tx
    .select()
    .from(handovers)
    .where(
      eq(handovers.id, tx.select({ id: pickupChecks.handoverId }).from(pickupChecks).where(isIt)),
    )
    .for("update");
  if (!file) throw notFound("الشحنة");
  const [found] = await tx
    .select({ row: shipments, check: pickupChecks })
    .from(shipments)
    .innerJoin(pickupChecks, eq(pickupChecks.shipmentId, shipments.id))
    .where(isIt)
    .for(SHIPMENT_LOCK, { of: shipments });
  if (!found) throw notFound("الشحنة");
  const { check, row } = found;
  if (!check.isOpen || check.answer !== null) {
    throw new AppError(409, "already_answered", "انتهى هذا السؤال، أو لم تعد الشحنة أمام المندوب");
  }
  return { check, file, row };
}

/** أجاب من يحق له والمندوب ما زال يعدّ، فتدخل عدده */
export const letIn = async (tx: Tx, file: HandoverFile, row: ShipmentRow): Promise<void> =>
  addItem(tx, await courierOf(tx, file), file, row);

/** التاجر بلا تطبيق، ووافق أن تُرسل كما هي. يُكتب اسمه، ويظهر أنه بلا تطبيق */
export const agreedInPerson = (tx: Tx, file: HandoverFile, row: ShipmentRow, name: string) =>
  elevated(tx, async () => {
    const open = await openCheck(tx, row.id);
    if (open?.kind !== "packing" || open.handoverId !== file.id) throw notAside();
    await answerCheck(tx, open.id, "agreed", { name });
    await letIn(tx, file, row);
  });

export const leaveAside = (tx: Tx, file: HandoverFile, row: ShipmentRow, by: Actor) =>
  elevated(tx, async () => {
    const open = await openCheck(tx, row.id);
    if (open?.handoverId !== file.id) throw notAside();
    await answerCheck(tx, open.id, "left", { id: by.id, name: by.fullName });
  });

/** انتهى الكشف، أو تحركت الشحنة بغير طريقه. ما وقف خارج عدده بقي عند التاجر */
export const closeChecks = (tx: Tx, of: { handoverId: number } | { shipmentId: number }) =>
  tx
    .update(pickupChecks)
    .set({ isOpen: false, answer: "left", answeredAt: new Date() })
    .where(
      and(
        eq(pickupChecks.isOpen, true),
        "handoverId" in of
          ? eq(pickupChecks.handoverId, of.handoverId)
          : eq(pickupChecks.shipmentId, of.shipmentId),
      ),
    );

/** ألغاها التاجر، أو أدخلها المخزن، أو أُعيد إرسالها قبل أن يُؤكد الكشف */
export async function followHandover(tx: Tx, { type, before, after }: ShipmentHappening) {
  if (before === null || type === "pick_up" || type === "return_to_merchant") return;
  const hasMoved = before.status !== after.status || before.direction !== after.direction;
  if (!hasMoved) return;
  await removeItem(tx, after.id);
  await elevated(tx, () => closeChecks(tx, { shipmentId: after.id }));
}

/** كما يراها المندوب أمامه: ما ينتظر، وما رفضه المدير في هذا الكشف */
export const asideOf = async (tx: Tx, handoverId: number) => {
  const rows = await elevated(tx, () =>
    tx
      .select({ check: pickupChecks, row: shipments, areaName: areas.name })
      .from(pickupChecks)
      .innerJoin(shipments, eq(shipments.id, pickupChecks.shipmentId))
      .leftJoin(areas, eq(areas.id, shipments.areaId))
      .where(
        and(
          eq(pickupChecks.handoverId, handoverId),
          or(pickupChecks.isOpen, eq(pickupChecks.answer, "refused")),
          isNull(handovers.endedAt),
        ),
      )
      .innerJoin(handovers, eq(handovers.id, pickupChecks.handoverId))
      .orderBy(asc(pickupChecks.id)),
  );
  return rows.map(({ check, row, areaName }) => ({
    ...{ number: row.number, recipientName: row.recipientName, areaName },
    ...{ kind: check.kind, value: check.value, seal: check.seal, answer: check.answer },
    needsPhoto: check.photo === null,
  }));
};

const notAside = () => new AppError(409, "not_aside", "هذه الشحنة ليست خارج العدد");
