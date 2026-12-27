/** ما يبقى مع المندوب بعد يومه: يمسحه بهاتفه، ثم يعدّه الشاهد ويؤكده */
import {
  mustReturn,
  normalizeCode,
  overKeepLimit,
  RETURN_REASONS,
  shipmentValue,
  type withColleagueSchema,
} from "@dahab/shared";
import { eq } from "drizzle-orm";
import type { z } from "zod";
import type { Db, Tx } from "../../db/client.ts";
import { areas, shipments } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { AppError } from "../../lib/errors.ts";
import { reserveAttempt } from "../auth/throttle.ts";
import { findParcel } from "../scans/find-parcel.ts";
import type { OperationsService } from "../shipments/operations.service.ts";
import {
  hasResult,
  lockShipment,
  needsResult,
  type ShipmentRow,
} from "../shipments/shipment-row.ts";
import {
  type CourierAtWork,
  heldBy,
  heldOf,
  isListed,
  isShown,
  keptSoFar,
  lockCourier,
} from "./held.ts";

export const allHeld = (tx: Tx, courier: CourierAtWork) =>
  heldBy(tx, eq(shipments.holderUserId, courier.id));

export const dayClosed = () => new AppError(409, "day_closed", "أقفل المندوب يومه");
const notWithYou = () => new AppError(409, "not_holder", "هذه الشحنة ليست بعهدتك");

export async function assertMayStay(
  tx: Tx,
  courier: CourierAtWork,
  row: ShipmentRow,
): Promise<void> {
  if (courier.day?.closedAt) throw dayClosed();
  if (isListed(row, courier) && !hasResult(row)) throw needsResult();
  const reason = mustReturn(heldOf(row), courier, courier.place);
  if (reason) throw new AppError(409, "must_return", `تعود إلى المخزن: ${RETURN_REASONS[reason]}`);
  const others = (await allHeld(tx, courier)).filter((held) => held.row.id !== row.id);
  const over = overKeepLimit(keptSoFar(others, courier), shipmentValue(row), courier.place.rules);
  if (over) throw new AppError(409, "over_limit", over);
}

/** ما قرأته كاميرا المندوب. لا يثبت بقاؤها حتى يعدّها الشاهد أمامه */
export const showParcel = (db: Db, actor: Actor, code: string): Promise<{ number: string }> =>
  db.asActor(actor, async (tx) => {
    const row = await findParcel(tx, actor, normalizeCode(code));
    if (row.holderUserId !== actor.id) throw notWithYou();
    const courier = await lockCourier(tx, actor.id);
    if (!isShown(row, courier)) await assertMayStay(tx, courier, row);
    await tx.update(shipments).set({ shownAt: new Date() }).where(eq(shipments.id, row.id));
    return { number: row.number };
  });

/** يأخذها من زميل تعطلت مركبته أو انتهى يومه، والشحنة أمامه. تنتقل بعهدته من هذه المسحة */
export const takeOver = (
  db: Db,
  operations: OperationsService,
  actor: Actor,
  code: string,
): Promise<Pick<ShipmentRow, "number" | "recipientName">> =>
  db.asActor(actor, async (tx) => {
    const row = await findParcel(tx, actor, normalizeCode(code));
    await operations.apply(tx, actor, row, { operation: "hand_over" });
    return { number: row.number, recipientName: row.recipientName };
  });

/** أرقامنا متسلسلة، فمن يجرّبها يجمع أسماء زبائن زملائه. وما لا يُقرأ ملصقه قليل في اليوم */
const MOST_ASKED_PER_DAY = 40;
const askedTooMuch = () =>
  new AppError(
    429,
    "asked_too_much",
    `سألت عن ${MOST_ASKED_PER_DAY} شحنة بأرقامها اليوم. امسح ملصقاتها، أو كلّم الفرع`,
  );

/** كتب رقمها ولم يمسحها. رقم واحد خطأ قد يكون شحنة أخرى عند زميل آخر، فيرى لمن هي وعند من */
export const withColleague = (
  db: Db,
  operations: OperationsService,
  actor: Actor,
  code: string,
): Promise<z.infer<typeof withColleagueSchema>> =>
  db.asActor(actor, async (tx) => {
    const row = await findParcel(tx, actor, normalizeCode(code));
    await operations.assertAllowed(tx, actor, row, "hand_over");
    const asked = await reserveAttempt(tx, `with-colleague:${actor.id}`, 24 * 60);
    if (asked > MOST_ASKED_PER_DAY) throw askedTooMuch();
    const [named] = await tx
      .select({ areaName: areas.name })
      .from(shipments)
      .leftJoin(areas, eq(areas.id, shipments.areaId))
      .where(eq(shipments.id, row.id));
    const { number, recipientName, holderName } = row;
    return { number, recipientName, areaName: named?.areaName ?? null, holderName };
  });

/** بدّل رأيه: يعيدها إلى المخزن، أو يمسحها من جديد */
export const hideParcel = (db: Db, actor: Actor, number: string): Promise<void> =>
  db.asActor(actor, async (tx) => {
    const row = await lockShipment(tx, actor, number);
    if (row.holderUserId !== actor.id) throw notWithYou();
    if ((await lockCourier(tx, actor.id)).day?.closedAt) throw dayClosed();
    await tx.update(shipments).set({ shownAt: null }).where(eq(shipments.id, row.id));
  });
