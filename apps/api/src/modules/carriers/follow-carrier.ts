/** ما يحدث للشحنة يغير سطرها عند الشركة وحسابها. يعمل بعد قيود المال، لأنها تقرأ أجرتها منه */
import { and, eq, inArray, ne } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { carrierParcels, shipments } from "../../db/schema/index.ts";
import { AppError } from "../../lib/errors.ts";
import type { ShipmentHappening } from "../../lib/events.ts";
import type { ShipmentRow } from "../shipments/shipment-row.ts";
import { carrierOf, type ParcelRow, parcelOf, saveParcel } from "./carrier-file.ts";
import { addLine, lineOf, postCarrier, takeBackLine } from "./carrier-money.ts";
import { assertPartSettled, endPartRefusal } from "./partial-refusal.ts";

/** لا تحدث لشحنة في قائمة شركة قبل أن تُخرج منها */
const LEAVES_LIST: readonly ShipmentHappening["type"][] = [
  "go_out",
  "load_transfer",
  "confirm_return",
  "declare_lost",
];

export async function followCarrier(tx: Tx, happening: ShipmentHappening): Promise<void> {
  const { type, before, after } = happening;
  if (before?.status === "at_warehouse" && LEAVES_LIST.includes(type)) {
    return assertNotListed(tx, after);
  }
  if (type === "recover") return relieveFound(tx, happening);
  const carrierId = before?.carrierId ?? null;
  if (carrierId === null) return;
  await assertPartSettled(tx, happening);
  switch (type) {
    case "deliver":
      return delivered(tx, happening, carrierId);
    case "correct_delivery":
      return corrected(tx, happening);
    case "back_to_warehouse":
      return cameBack(tx, happening, carrierId);
    case "declare_lost":
      return end(tx, await parcelOf(tx, after.id), happening.at);
    default:
      return;
  }
}

/** ما في قائمة شركة لا يخرج مع مندوب ولا في رحلة، فلا يُسند إلى مندوب أيضاً */
export async function assertNotListed(tx: Tx, { id }: ShipmentRow): Promise<void> {
  const parcel = await parcelOf(tx, id);
  if (parcel?.status !== "listed" && parcel?.status !== "given") return;
  const { name } = await carrierOf(tx, parcel.carrierId);
  throw new AppError(409, "in_carrier_list", `في قائمة ${name}. أخرجها منها أولاً`);
}

async function end(tx: Tx, parcel: ParcelRow | null, endedAt: Date): Promise<void> {
  if (parcel) await saveParcel(tx, parcel.id, { status: "ended", endedAt, askedAt: null });
}

async function delivered(tx: Tx, happening: ShipmentHappening, carrierId: number): Promise<void> {
  const { after, at } = happening;
  const parcel = await parcelOf(tx, after.id);
  if (!parcel) throw new Error(`${after.number} is with a carrier and in no list`);
  const { codAmount: cash } = after;
  const { fee } = parcel;
  await addLine(tx, after, { kind: "delivery", carrierId, cash, fee, amount: cash - fee, at });
  await endPartRefusal(tx, happening, parcel);
  await end(tx, parcel, at);
  await holdPart(tx, after, parcel, at);
}

/** ما لم يأخذه الزبون يبقى بعهدة الشركة حتى يصل مخزننا. لا أجرة له، وأخبارها برقمها نفسه تصير عنه */
async function holdPart(
  tx: Tx,
  { id }: ShipmentRow,
  { batchId, carrierId, branchId, number, confirmedAt, confirmedByName }: ParcelRow,
  at: Date,
): Promise<void> {
  await elevated(tx, async () => {
    const [part] = await tx
      .select({ id: shipments.id })
      .from(shipments)
      .where(and(eq(shipments.splitFromId, id), eq(shipments.status, "out_for_delivery")));
    if (!part) return;
    await tx.insert(carrierParcels).values({
      ...{ batchId, carrierId, branchId, number, shipmentId: part.id, status: "held" },
      ...{ fee: 0, returnFee: 0, confirmedAt, confirmedByName, heardAt: at },
    });
  });
}

/** أُلغي التسليم، فعاد ما رجع منها إلى أصله */
const releaseParts = (tx: Tx, { id }: ShipmentRow, at: Date) =>
  elevated(tx, () =>
    tx
      .update(carrierParcels)
      .set({ status: "removed", endedAt: at, askedAt: null })
      .where(
        and(
          ne(carrierParcels.status, "removed"),
          inArray(
            carrierParcels.shipmentId,
            tx.select({ id: shipments.id }).from(shipments).where(eq(shipments.splitFromId, id)),
          ),
        ),
      ),
  );

/** عادت إلى عهدة الشركة كأنها لم تُسلَّم. قيدها عكسه قسم المال */
async function corrected(tx: Tx, { after, at }: ShipmentHappening): Promise<void> {
  const line = await lineOf(tx, after.id, "delivery");
  const parcel = await parcelOf(tx, after.id);
  const isDecided = line?.decidedByName && line.cash === line.saidCash;
  if (isDecided || parcel?.refusedCash != null) {
    throw new AppError(409, "amount_decided", "حُسم فرق مبلغها مع الشركة، فلا يُصحح تسليمها");
  }
  if (line) await takeBackLine(tx, after, line, "delivery_undone", at);
  if (parcel) await saveParcel(tx, parcel.id, { status: "held", endedAt: null });
  await releaseParts(tx, after, at);
}

/** رجعت إلى مخزننا بلا تسليم. لها أجرة راجع إن اتفقنا عليها */
async function cameBack(
  tx: Tx,
  { after, at, actor }: ShipmentHappening,
  carrierId: number,
): Promise<void> {
  const parcel = await parcelOf(tx, after.id);
  await end(tx, parcel, at);
  const fee = parcel?.returnFee ?? 0;
  if (fee === 0) return;
  await postCarrier(
    tx,
    after,
    { kind: "carrier_return", carrierId, change: -fee, at, actor },
    { account: "carrier_expense", change: fee },
  );
  await addLine(tx, after, { kind: "return_fee", carrierId, fee, amount: -fee, at });
}

/** وُجدت بعد أن حُسبت على الشركة، فيسقط عنها ما حُسب */
async function relieveFound(tx: Tx, { after, at, actor }: ShipmentHappening): Promise<void> {
  const line = await lineOf(tx, after.id, "lost");
  const relieved = await lineOf(tx, after.id, "lost_relieved");
  if (!line || (relieved && relieved.id > line.id)) return;
  await takeBackLine(tx, after, line, "lost_relieved", at);
  await postCarrier(
    tx,
    after,
    { kind: "carrier_relieved", carrierId: line.carrierId, change: -line.amount, at, actor },
    { account: "compensation_recovery", change: -line.amount },
  );
}
