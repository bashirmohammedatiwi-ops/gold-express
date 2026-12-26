/** الشحنة التي أمام الماسح: من رقمنا، أو رقمها في النظام القديم، أو رقم وصل التاجر */
import { OUR_NUMBER, type ParcelChoice, SCAN_REFUSALS } from "@dahab/shared";
import { and, asc, eq, ne, or, type SQL, sql } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { shipments } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { AppError } from "../../lib/errors.ts";
import { IS_OPEN, shipmentsInScope } from "../../lib/scope.ts";
import { SHIPMENT_LOCK, type ShipmentRow } from "../shipments/shipment-row.ts";

export const refuse = (code: keyof typeof SCAN_REFUSALS, message: string = SCAN_REFUSALS[code]) =>
  new AppError(409, code, message);

/** ما رجع منها عليه ملصقها القديم، حتى يُطبع ملصقه */
async function inHand(tx: Tx, row: ShipmentRow): Promise<ShipmentRow> {
  if (row.status !== "partially_delivered") return row;
  const [part] = await tx
    .select()
    .from(shipments)
    .where(and(eq(shipments.splitFromId, row.id), IS_OPEN))
    .for(SHIPMENT_LOCK);
  return part ?? row;
}

const choiceOf = (code: string, row: ShipmentRow): ParcelChoice => ({
  code,
  number: row.number,
  recipientName: row.recipientName,
  merchantName: row.merchantName,
});

/** ملصق قديم يشبه رقماً من أرقامنا: لا يُعرف أيهما في يده إلا بسؤاله */
function whichOf(ours: ShipmentRow, old: ShipmentRow): AppError {
  const error = refuse("choose_parcel");
  error.choices = [
    choiceOf(OUR_NUMBER + ours.number, ours),
    choiceOf(OUR_NUMBER + old.number, old),
  ];
  return error;
}

/** بأي من الرقمين، وفي نطاقه وحده */
async function byNumber(tx: Tx, actor: Actor, code: string): Promise<ShipmentRow | undefined> {
  const find = async (where: SQL | undefined) => {
    const [row] = await tx
      .select()
      .from(shipments)
      .where(and(where, shipmentsInScope(actor)))
      .for(SHIPMENT_LOCK);
    return row;
  };
  if (code.startsWith(OUR_NUMBER)) {
    return find(eq(shipments.number, code.slice(OUR_NUMBER.length)));
  }
  const ours = await find(eq(shipments.number, code));
  const old = await find(and(eq(shipments.oldNumber, code), ne(shipments.status, "cancelled")));
  if (ours && old) throw whichOf(ours, old);
  return ours ?? old;
}

export async function findParcel(tx: Tx, actor: Actor, code: string): Promise<ShipmentRow> {
  const row = await byNumber(tx, actor, code);
  if (row) return inHand(tx, row);
  // ملصق التاجر عليه رقم وصله هو، وقد يتكرر بين تاجرين
  const [found, another] = await tx
    .select()
    .from(shipments)
    .where(and(eq(shipments.reference, code), shipmentsInScope(actor)))
    .orderBy(asc(shipments.id))
    .limit(2)
    .for(SHIPMENT_LOCK);
  if (another) throw refuse("many_matches");
  if (found) return inHand(tx, found);
  const { rows } = await tx.execute<{ branch: string | null }>(
    sql`select parcel_branch(${code}) as branch`,
  );
  const branch = rows[0]?.branch;
  if (!branch) throw refuse("unknown_code");
  const [lost] = await elevated(tx, () =>
    tx
      .select({ id: shipments.id })
      .from(shipments)
      .where(
        and(
          or(eq(shipments.number, code), eq(shipments.oldNumber, code)),
          eq(shipments.status, "lost"),
        ),
      ),
  );
  throw new AppError(
    409,
    "other_branch",
    lost
      ? `شحنة ${branch}، ومسجلة مفقودة ويبحثون عنها. احتفظ بها وأخبر مديرك`
      : `شحنة ${branch}، ولا تخص هذا الفرع`,
  );
}
