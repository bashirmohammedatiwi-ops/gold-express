/** حياة كشف العد: يُفتح، ويُعد من جهتنا، ثم يؤكده التاجر فتنتقل العهدة، أو يعود */
import type { HandoverKind } from "@dahab/shared";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { handoverItems, handovers, pickups } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { AppError } from "../../lib/errors.ts";
import { payPickup } from "../money/pickup-pay.ts";
import type { OperationsService } from "../shipments/operations.service.ts";
import type { ShipmentRow } from "../shipments/shipment-row.ts";
import { closeChecks } from "./check-rows.ts";
import {
  addItem,
  courierOf,
  type HandoverFile,
  lockItems,
  OPERATION_OF,
} from "./handover-items.ts";
import { holdRaised } from "./high-value.ts";
import { type Flaw, reportFlaw } from "./objections.ts";
import { isAt, type Place } from "./places.ts";

/** من عدّ من جهة التاجر. memberId فارغ لمن لا يستعمل التطبيق، فيُكتب اسمه */
export interface Counter {
  memberId: number | null;
  name: string;
}
/** ينتهي الكشف بين رفض الفتح وقراءته، فيُفتح غيره في المحاولة التالية */
const TRIES = 5;

/** يفتح كشفاً، أو يكمل المفتوح للمكان نفسه */
export async function openFile(
  tx: Tx,
  actor: Actor,
  kind: HandoverKind,
  { merchantId, storeId, branchId }: Place,
): Promise<HandoverFile> {
  const place = { merchantId, storeId, branchId };
  return elevated(tx, async () => {
    for (let tried = 0; tried < TRIES; tried++) {
      const [created] = await tx
        .insert(handovers)
        .values({
          ...{ ...place, kind, openedBy: actor.id, openedByName: actor.fullName },
          ...(kind === "pickup" ? { courierId: actor.id, courierName: actor.fullName } : {}),
        })
        .onConflictDoNothing()
        .returning();
      if (created) return created;
      const [open] = await tx
        .select()
        .from(handovers)
        .where(
          and(
            isAt(handovers, place),
            eq(handovers.branchId, branchId),
            eq(handovers.kind, kind),
            eq(handovers.status, "counting"),
          ),
        )
        .for("update");
      if (open) return open;
    }
    throw new AppError(409, "try_again", "يعمل غيرك على هذا الكشف الآن. أعد المحاولة");
  });
}

const save = (tx: Tx, id: number, values: Partial<typeof handovers.$inferInsert>) =>
  elevated(tx, () => tx.update(handovers).set(values).where(eq(handovers.id, id)));

/** انتهى العد من جهتنا */
export async function sendFile(tx: Tx, file: HandoverFile): Promise<void> {
  if (file.status !== "counting") throw notCounting();
  if (await isHeld(tx, file)) return;
  if ((await countOf(tx, file.id)) === 0)
    throw new AppError(409, "nothing_scanned", "لم تُمسح شحنة");
  await save(tx, file.id, { status: "confirming", sentAt: new Date() });
  // اكتفى بما في عدده، فما وقف خارجه بقي عند التاجر ولا يُسأل عنه أحد
  await elevated(tx, () => closeChecks(tx, { handoverId: file.id }));
}

/** مسحة راجع في المخزن. لكل متجر كشفه، فيؤكده من يعمل فيه. يعيد رقمه */
export async function addReturn(
  tx: Tx,
  actor: Actor,
  branchId: number,
  row: ShipmentRow,
): Promise<number> {
  const { merchantId, storeId } = row;
  const file = await openFile(tx, actor, "return", { merchantId, storeId, branchId });
  await addItem(tx, actor, file, row);
  return file.id;
}

/** الرواجع التي مُسحت لتاجر واحد، ولكل متجر كشفه. الفارغ منها لا يبقى */
export async function sendReturns(tx: Tx, merchantId: number, branchId: number): Promise<void> {
  const files = await elevated(tx, () =>
    tx
      .select()
      .from(handovers)
      .where(
        and(
          eq(handovers.merchantId, merchantId),
          eq(handovers.branchId, branchId),
          eq(handovers.kind, "return"),
          eq(handovers.status, "counting"),
        ),
      )
      .orderBy(handovers.id)
      .for("update"),
  );
  for (const file of files) {
    if ((await countOf(tx, file.id)) > 0) await sendFile(tx, file);
    else await save(tx, file.id, { status: "cancelled", endedAt: new Date() });
  }
}

/** عدّ التاجر غير ما عددناه. يعيد المندوب العد أمامه */
export async function countAgain(tx: Tx, file: HandoverFile, note: string): Promise<void> {
  await save(tx, file.id, { status: "counting", sentAt: null, note });
}

/** رُفعت قيمة بعضها بعد مسحه، فيعود الكشف إلى المندوب ومعه السبب */
async function isHeld(tx: Tx, file: HandoverFile): Promise<boolean> {
  const held = await elevated(tx, () => holdRaised(tx, file));
  if (held.length === 0) return false;
  const which = held.length === 1 ? `قيمة ${held[0]}` : `قيم ${held.length} شحنات`;
  await countAgain(tx, file, `ارتفعت ${which} بعد مسحها، وتحتاج موافقة المدير`);
  return true;
}

/** من سيوصل الراجع. بعهدته ما فيه حتى يؤكده التاجر أو يعود */
export const giveTo = (tx: Tx, file: HandoverFile, courier: { id: string; fullName: string }) =>
  save(tx, file.id, { courierId: courier.id, courierName: courier.fullName });

const closeItems = (tx: Tx, file: HandoverFile) =>
  elevated(tx, async () => {
    await tx
      .update(handoverItems)
      .set({ isOpen: false })
      .where(eq(handoverItems.handoverId, file.id));
    await closeChecks(tx, { handoverId: file.id });
  });

/** لم يتم. ما فيه يبقى حيث كان: عند التاجر، أو يرجع إلى المخزن */
export async function callOff(tx: Tx, file: HandoverFile, note: string): Promise<void> {
  assertOpen(file);
  await closeItems(tx, file);
  await save(tx, file.id, { status: "cancelled", endedAt: new Date(), note });
}

/** أكد التاجر. من هنا تنتقل العهدة، وما قال إنه لم يستلمه يبقى بعهدتنا. false: عاد إلى العد */
export async function finish(
  tx: Tx,
  operations: OperationsService,
  file: HandoverFile,
  counter: Counter,
  flaws: readonly Flaw[] = [],
): Promise<boolean> {
  assertOpen(file);
  if (await isHeld(tx, file)) return false;
  await elevated(tx, async () => {
    const items = await lockItems(tx, file.id);
    if (items.length === 0) throw new AppError(409, "nothing_scanned", "لم يبق في الكشف شيء");
    const courier = await courierOf(tx, file);
    await closeItems(tx, file);
    const found = new Map(flaws.map((flaw) => [flaw.number, flaw]));
    for (const { row } of items) {
      const said = found.get(row.number);
      const after =
        said?.flaw === "not_received"
          ? row
          : await operations.apply(tx, courier, row, { operation: OPERATION_OF[file.kind] });
      if (said) await reportFlaw(tx, file, after, said, counter.name);
    }
    const now = new Date();
    const taken = items.filter(({ row }) => found.get(row.number)?.flaw !== "not_received").length;
    const pickup = { handoverId: file.id, courier, branchId: file.branchId, taken, at: now };
    await save(tx, file.id, {
      ...{ status: "done", sentAt: file.sentAt ?? now, endedAt: now },
      ...(file.kind === "pickup" && { courierPay: await payPickup(tx, pickup) }),
      ...{ confirmedByMember: counter.memberId, confirmedByName: counter.name },
    });
    if (file.kind === "pickup") await endPickup(tx, file);
  });
  return true;
}

/** طلب المكان نفسه انتهى، ولو جاءه المندوب بلا أن يُسند إليه */
const endPickup = (tx: Tx, file: HandoverFile) =>
  tx
    .update(pickups)
    .set({
      ...{ status: "done", endedAt: new Date(), handoverId: file.id },
      ...{ courierId: file.courierId, courierName: file.courierName },
    })
    .where(and(isAt(pickups, file), isNull(pickups.endedAt)));

const countOf = (tx: Tx, handoverId: number) =>
  elevated(tx, () =>
    tx.$count(
      handoverItems,
      and(eq(handoverItems.handoverId, handoverId), eq(handoverItems.isOpen, true)),
    ),
  );

export const IS_OPEN_FILE = inArray(handovers.status, ["counting", "confirming"]);
export function assertOpen({ status }: HandoverFile): void {
  if (status === "done" || status === "cancelled") {
    throw new AppError(409, "handover_ended", "انتهى هذا الكشف");
  }
}
const notCounting = () => new AppError(409, "already_sent", "أُرسل العدد وينتظر تأكيد التاجر");
