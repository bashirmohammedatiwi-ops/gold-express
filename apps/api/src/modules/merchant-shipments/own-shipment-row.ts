/** صف شحنة التاجر لمن سيغيّرها من فريقه */
import { and, eq } from "drizzle-orm";
import { elevated, onlyRow, type Tx } from "../../db/client.ts";
import { shipments } from "../../db/schema/index.ts";
import { notFound } from "../../lib/errors.ts";
import type { Member } from "../../lib/member.ts";
import { shipmentsOfMember } from "../../lib/scope.ts";
import { SHIPMENT_LOCK, type ShipmentRow } from "../shipments/shipment-row.ts";

const ownBy = (member: Member, number: string) =>
  and(eq(shipments.number, number), shipmentsOfMember(member));
export async function assertOwn(tx: Tx, member: Member, number: string): Promise<void> {
  if ((await tx.$count(shipments, ownBy(member, number))) === 0) throw notFound("الشحنة");
}
/** القاعدة لا تقفل للتاجر ما استلمناه، فيُفحص حقه فيها أولاً ثم تُقفل بصلاحية النظام */
export async function lockOwn(tx: Tx, member: Member, number: string): Promise<ShipmentRow> {
  await assertOwn(tx, member, number);
  return onlyRow(
    await elevated(tx, () =>
      tx.select().from(shipments).where(ownBy(member, number)).for(SHIPMENT_LOCK),
    ),
  );
}
