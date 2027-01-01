/** صف الشحنة وأحداثها: القفل والتسجيل */
import { maskPhone } from "@dahab/shared";
import { and, eq, type SQL, sql } from "drizzle-orm";
import { elevated, onlyRow, type Tx } from "../../db/client.ts";
import { carrierParcels, shipmentEvents, shipments } from "../../db/schema/index.ts";
import { type Actor, type Signer, signerOf } from "../../lib/actor.ts";
import { AppError, notFound } from "../../lib/errors.ts";
import type { Member } from "../../lib/member.ts";
import { shipmentsInScope } from "../../lib/scope.ts";

export type ShipmentRow = typeof shipments.$inferSelect;
export type ShipmentPatch = Partial<typeof shipments.$inferInsert>;
/** من يُكتب الحدث باسمه: موظف عندنا، أو موظف التاجر من تطبيقه */
export type Author = { actor: Actor } | { member: Pick<Member, "id" | "fullName"> };
/** ومنهم الزبون من صفحة شحنته. لا حساب له، فيُكتب اسمه وحده */
export type OutsideAuthor = Extract<Author, { member: unknown }> | { customer: Signer };
export type AnyAuthor = Author | OutsideAuthor;
/** ما ينفذه النظام وحده في وقته، بلا أن يطلبه أحد */
export type SystemAuthor = { system: string };
export function signedBy(author: AnyAuthor | SystemAuthor, { currentBranchId }: ShipmentRow) {
  if ("actor" in author) {
    const { id, fullName, branchId } = author.actor;
    return { actorId: id, actorName: fullName, branchId: branchId ?? currentBranchId };
  }
  if ("system" in author) return { actorName: author.system, branchId: currentBranchId };
  const signer = "member" in author ? signerOf(author.member) : author.customer;
  return { memberId: signer.memberId, actorName: signer.fullName, branchId: currentBranchId };
}
type EventInput = Omit<typeof shipmentEvents.$inferInsert, "shipmentId" | "status">;
/** باسم من يُكتب الحدث، وأين */
export type Signature = Pick<EventInput, "actorId" | "memberId" | "actorName" | "branchId">;

/** سُجلت نتيجة زيارتها الحالية، أو أُوقفت قبلها */
export const hasResult = (row: ShipmentRow): boolean =>
  row.attemptFailedAt !== null || row.notReachedAt !== null || row.returnDecidedAt !== null;
export const needsResult = () =>
  new AppError(409, "needs_result", "سجّل نتيجة زيارتها أولاً، أو «لم يصل إليها»");

/**
 * يمنع تغييرها ولا يمنع الإشارة إليها. القفل الأقوى يوقف من يكتب مستحقها وهو ينتظر المندوب،
 * فينتظر كل منهما الآخر.
 */
export const SHIPMENT_LOCK = "no key update";

/** بصلاحية النظام، لمن رأى في نطاقه ما يخصها */
export const holdShipment = (tx: Tx, id: number): Promise<ShipmentRow> =>
  elevated(tx, async () =>
    onlyRow(await tx.select().from(shipments).where(eq(shipments.id, id)).for(SHIPMENT_LOCK)),
  );

/** ما يراه من يسأل، بلا قفل. لمن يقفل بعدها مع غيرها بترتيب واحد */
export async function shipmentSeen(
  tx: Tx,
  visible: SQL | undefined,
  number: string,
): Promise<ShipmentRow> {
  const [row] = await tx
    .select()
    .from(shipments)
    .where(and(eq(shipments.number, number), visible));
  if (!row) throw notFound("الشحنة");
  return row;
}

export async function lockShipment(tx: Tx, actor: Actor, number: string): Promise<ShipmentRow> {
  const [row] = await tx
    .select()
    .from(shipments)
    .where(and(eq(shipments.number, number), shipmentsInScope(actor)))
    .for(SHIPMENT_LOCK);
  if (!row) throw notFound("الشحنة");
  return row;
}

export async function recordEvent(tx: Tx, row: ShipmentRow, event: EventInput): Promise<void> {
  await tx.insert(shipmentEvents).values({ ...event, shipmentId: row.id, status: row.status });
}

type Values = Record<string, unknown>;
/** الخط الزمني يراه كل الفروع، فلا يظهر فيه ما يخص الأسعار ولا أرقام الهاتف كاملة */
const INTERNAL_FIELDS = ["destinationShare", "feeSource", "agreementId"];
const shown = (values: Values): Values =>
  Object.fromEntries(
    Object.entries(values)
      .filter(([key]) => !INTERNAL_FIELDS.includes(key))
      .map(([key, value]) => [
        key,
        key.startsWith("recipientPhone") && typeof value === "string" ? maskPhone(value) : value,
      ]),
  );
export const forTimeline = ({ before, after }: { before: Values; after: Values }) => ({
  before: shown(before),
  after: shown(after),
});

/** الفرع الذي تقصده الشحنة في اتجاهها الحالي */
export const HEADED_TO = sql`case ${shipments.direction} when 'return' then ${shipments.originBranchId}
  else ${shipments.destinationBranchId} end`;

/** في قائمة شركة توصيل ولم تصر بعهدتها: لا تُحمّل في رحلة ولا تخرج مع مندوب، فلا تُعرض لهما */
export const IN_CARRIER_LIST = sql`exists (select 1 from ${carrierParcels}
  where ${carrierParcels.shipmentId} = ${shipments.id}
    and ${carrierParcels.status} in ('listed', 'given'))`;
