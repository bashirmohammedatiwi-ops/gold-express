/** صف الشحنة وأحداثها: القفل والتسجيل */
import { maskPhone } from "@dahab/shared";
import { and, eq, sql } from "drizzle-orm";
import type { Tx } from "../../db/client.ts";
import { shipmentEvents, shipments } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { AppError, notFound } from "../../lib/errors.ts";
import type { Member } from "../../lib/member.ts";
import { shipmentsInScope } from "../../lib/scope.ts";

export type ShipmentRow = typeof shipments.$inferSelect;
export type ShipmentPatch = Partial<typeof shipments.$inferInsert>;
/** من يُكتب الحدث باسمه: موظف عندنا، أو موظف التاجر من تطبيقه */
export type Author = { actor: Actor } | { member: Pick<Member, "id" | "fullName"> };
export const signedBy = (author: Author, { currentBranchId }: ShipmentRow) =>
  "member" in author
    ? {
        memberId: author.member.id,
        actorName: author.member.fullName,
        branchId: currentBranchId,
      }
    : {
        actorId: author.actor.id,
        actorName: author.actor.fullName,
        branchId: author.actor.branchId ?? currentBranchId,
      };
type EventInput = Omit<typeof shipmentEvents.$inferInsert, "shipmentId" | "status">;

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
