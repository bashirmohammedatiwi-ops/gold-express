/** الشحنة التي أمام الماسح: من رقمنا، أو من رقم وصل التاجر */
import { SCAN_REFUSALS } from "@dahab/shared";
import { and, asc, eq, sql } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { shipments } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { AppError } from "../../lib/errors.ts";
import { IS_OPEN, shipmentsInScope } from "../../lib/scope.ts";
import { SHIPMENT_LOCK, type ShipmentRow } from "../shipments/shipment-row.ts";

export const refuse = (code: keyof typeof SCAN_REFUSALS, message: string = SCAN_REFUSALS[code]) =>
  new AppError(409, code, message);

/** أرقام عربية ومسافات تأتي مع الكتابة باليد أو من بعض الماسحات */
export const normalizeCode = (code: string): string =>
  code
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x660))
    .replace(/\s/g, "")
    .toUpperCase();

/** ما رجع منها عليه ملصقها القديم، حتى يُطبع ملصقه */
async function partInHand(tx: Tx, { id }: ShipmentRow): Promise<ShipmentRow | undefined> {
  const [part] = await tx
    .select()
    .from(shipments)
    .where(and(eq(shipments.splitFromId, id), IS_OPEN))
    .for(SHIPMENT_LOCK);
  return part;
}

export async function findParcel(tx: Tx, actor: Actor, code: string): Promise<ShipmentRow> {
  const inScope = shipmentsInScope(actor);
  const [row] = await tx
    .select()
    .from(shipments)
    .where(and(eq(shipments.number, code), inScope))
    .for(SHIPMENT_LOCK);
  if (row?.status === "partially_delivered") return (await partInHand(tx, row)) ?? row;
  if (row) return row;
  // ملصق التاجر عليه رقم وصله هو، وقد يتكرر بين تاجرين
  const [found, another] = await tx
    .select()
    .from(shipments)
    .where(and(eq(shipments.reference, code), inScope))
    .orderBy(asc(shipments.id))
    .limit(2)
    .for(SHIPMENT_LOCK);
  if (another) throw refuse("many_matches");
  if (found) return found;
  const { rows } = await tx.execute<{ branch: string | null }>(
    sql`select parcel_branch(${code}) as branch`,
  );
  const branch = rows[0]?.branch;
  if (!branch) throw refuse("unknown_code");
  const [lost] = await elevated(tx, () =>
    tx
      .select({ id: shipments.id })
      .from(shipments)
      .where(and(eq(shipments.number, code), eq(shipments.status, "lost"))),
  );
  throw new AppError(
    409,
    "other_branch",
    lost
      ? `شحنة ${branch}، ومسجلة مفقودة ويبحثون عنها. احتفظ بها وأخبر مديرك`
      : `شحنة ${branch}، ولا تخص هذا الفرع`,
  );
}
