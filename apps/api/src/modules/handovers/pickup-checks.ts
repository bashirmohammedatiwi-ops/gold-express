/** ما مسحه المندوب ووقف خارج عدده. يدخل العدد عندما يجيب التاجر عن تغليفه، أو المدير عن قيمته */
import { and, asc, eq, isNull, or } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { areas, handovers, pickupChecks, shipments } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { AppError } from "../../lib/errors.ts";
import type { ShipmentHappening } from "../../lib/events.ts";
import { expectOwnPhoto } from "../delivery-proof/shipment-photos.service.ts";
import type { ShipmentRow } from "../shipments/shipment-row.ts";
import { answerCheck, closeChecks, openCheck } from "./check-rows.ts";
import { addItem, courierOf, type HandoverFile, removeItem, takeOut } from "./handover-items.ts";
import { valueNow, waitsForManager } from "./high-value.ts";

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
    return waitsForManager(tx, courier, file, row);
  });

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
  await expectOwnPhoto(tx, courier, row, photo);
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
  await expectOwnPhoto(tx, courier, row, photo);
  await elevated(tx, () =>
    tx.update(pickupChecks).set({ photo, seal }).where(eq(pickupChecks.id, open.id)),
  );
}

/** أجاب من يحق له والمندوب ما زال يعدّ، فتدخل عدده إلا إذا بقي للمدير كلام فيها */
export async function letIn(tx: Tx, file: HandoverFile, row: ShipmentRow): Promise<void> {
  const courier = await courierOf(tx, file);
  if (!(await waitsForManager(tx, courier, file, row))) await addItem(tx, courier, file, row);
}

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

/** ألغاها التاجر، أو أدخلها المخزن، أو أُعيد إرسالها قبل أن يُؤكد الكشف */
export async function followHandover(tx: Tx, { type, before, after }: ShipmentHappening) {
  if (before === null || type === "pick_up" || type === "return_to_merchant") return;
  const hasMoved = before.status !== after.status || before.direction !== after.direction;
  if (!hasMoved) return;
  await elevated(tx, async () => {
    await removeItem(tx, after.id);
    await closeChecks(tx, { shipmentId: after.id });
  });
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
    ...{ kind: check.kind, value: valueNow(check, row), seal: check.seal, answer: check.answer },
    needsPhoto: check.photo === null,
  }));
};

const notAside = () => new AppError(409, "not_aside", "هذه الشحنة ليست خارج العدد");
