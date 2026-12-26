/**
 * صف التغيير: من عليه أن يؤكده الآن، ومهلته، وإغلاقه. تُكتب كلها بصلاحية النظام بعد فحوص الخدمة،
 * لأن من ينقل الشحنة أو يستلمها لا يعمل في المتابعة. من يناديها أقفل الشحنة قبلها.
 */
import { randomUUID } from "node:crypto";
import {
  CHANGES,
  type ChangeKind,
  type ChangeStatus,
  COURIER_ANSWER_MINUTES,
  changePlace,
  formatDate,
  formatMoney,
  maskPhone,
  OPEN_CHANGES,
  STORE_ANSWER_MINUTES,
  type TicketChannel,
} from "@dahab/shared";
import { and, asc, desc, eq, inArray, isNull } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { shipmentChanges, tickets } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { dueAt } from "../../lib/workplace.ts";
import { isAtWork } from "../courier-days/duty.ts";
import type { ShipmentRow } from "../shipments/shipment-row.ts";
import {
  addEvent,
  backToUs,
  lockTicket,
  openTicket,
  saveTicket,
  type TicketRow,
  type Who,
} from "../tickets/ticket-file.ts";
import { reply, theirTurn } from "../tickets/ticket-moves.ts";
import { aboutShipment } from "../tickets/ticket-subject.ts";

export type ChangeRow = typeof shipmentChanges.$inferSelect;
type Values = typeof shipmentChanges.$inferInsert;

export const IS_OPEN_CHANGE = inArray(shipmentChanges.status, [...OPEN_CHANGES]);

/** يقفلها */
export const openChangesOf = (tx: Tx, shipmentId: number): Promise<ChangeRow[]> =>
  elevated(tx, () =>
    tx
      .select()
      .from(shipmentChanges)
      .where(and(eq(shipmentChanges.shipmentId, shipmentId), IS_OPEN_CHANGE))
      .orderBy(asc(shipmentChanges.id))
      .for("update"),
  );

export const saveChange = (tx: Tx, id: number, values: Partial<Values>) =>
  elevated(tx, () => tx.update(shipmentChanges).set(values).where(eq(shipmentChanges.id, id)));

export const endChange = (tx: Tx, id: number, status: ChangeStatus) =>
  saveChange(tx, id, { status, dueAt: null });

/** عرفه من بيده الشحنة بطريق آخر، فلا يُسأل عنه */
export const answerForHolder = (
  tx: Tx,
  id: number,
  holder: { id: string | null; fullName: string },
) =>
  saveChange(tx, id, {
    ...{ status: "seen", dueAt: null, answeredAt: new Date() },
    ...{ answeredBy: holder.id, answeredByName: holder.fullName },
  });

/** ما يُطلب منه التأكيد، ومتى تنتهي مهلته. بلا مهلة خارج دوام المندوب وفي الطريق */
export async function custodyOf(tx: Tx, row: ShipmentRow) {
  const place = changePlace(row);
  const branchId = (place === "road" && row.nextBranchId) || row.currentBranchId;
  const at = { place, branchId, holderId: place === "courier" ? row.holderUserId : null };
  if (place === "road") return { ...at, dueAt: null };
  if (place !== "courier") {
    const due = await dueAt(tx, branchId, { clock: "work", minutes: STORE_ANSWER_MINUTES });
    return { ...at, dueAt: due };
  }
  const isWorking = row.holderUserId !== null && (await isAtWork(tx, row.holderUserId));
  return {
    ...at,
    dueAt: isWorking ? new Date(Date.now() + COURIER_ANSWER_MINUTES * 60_000) : null,
  };
}

/** التغيير في سطر، لمن يقرأ التذكرة أو رسالة الرفض. الرقم الكامل لا يُكتب في نص */
export function changeText({ kind, after }: Pick<ChangeRow, "kind" | "after">): string {
  if (after === null) return CHANGES[kind];
  return `${CHANGES[kind]}: ${shownValue(kind, after)}`;
}
function shownValue(kind: ChangeKind, value: string): string {
  if (kind === "date") return formatDate(value);
  if (kind === "amount") return formatMoney(Number(value));
  return isPhone(kind) ? maskPhone(value) : value;
}
/** ما هو حقل في الشحنة، وترجع قيمته القديمة كما كانت. الموعد والإلغاء عمليتان */
export const FIELD_KINDS = [
  "address",
  "phone",
  "phone2",
  "note",
  "amount",
] as const satisfies ChangeKind[];
export type FieldKind = (typeof FIELD_KINDS)[number];
export const isField = (kind: ChangeKind): kind is FieldKind =>
  (FIELD_KINDS as readonly ChangeKind[]).includes(kind);
export const isPhone = (kind: ChangeKind): boolean => kind === "phone" || kind === "phone2";

/** يقفلها */
async function openTicketOf(tx: Tx, { shipmentId, asker }: ChangeRow): Promise<TicketRow | null> {
  const [open] = await tx
    .select({ id: tickets.id })
    .from(tickets)
    .where(
      and(
        eq(tickets.shipmentId, shipmentId),
        eq(tickets.topic, "change"),
        isNull(tickets.closedAt),
        eq(tickets.asker, asker),
      ),
    )
    .orderBy(desc(tickets.id))
    .limit(1);
  return open ? lockTicket(tx, open.id) : null;
}

/** القرار جواب تذكرته أيضاً، ولا يبقى فيها عمل علينا */
export const tellDecision = (
  tx: Tx,
  change: ChangeRow,
  { actor, note, accept }: { actor: Actor; note: string; accept: boolean },
): Promise<void> =>
  elevated(tx, async () => {
    const open = await openTicketOf(tx, change);
    if (!open) return;
    const said = `${accept ? "قُبل" : "لم يُقبل"}: ${changeText(change)}. ${note}`;
    await reply(tx, actor, open, said);
    await saveTicket(tx, open.id, theirTurn("solved"));
  });

/** من كتبه بنفسه، ومن أين */
interface FromOutside {
  channel: TicketChannel;
  name: string | null;
  /** رقم الطلب الذي يحمله هاتفه */
  requestId?: string;
}

/** يصل الدعم في تذكرة الشحنة نفسها إن كانت مفتوحة، وإلا في تذكرة جديدة عاجلة */
export async function tellSupport(
  tx: Tx,
  row: ShipmentRow,
  change: ChangeRow,
  { why, actor, from }: { why: string; actor: Who; from?: FromOutside },
): Promise<void> {
  const text = `${why}. ${changeText(change)}`;
  await elevated(tx, async () => {
    const open = await openTicketOf(tx, change);
    if (open) {
      await backToUs(tx, open);
      await addEvent(tx, open.id, "answer", actor, text);
      return;
    }
    await openTicket(tx, {
      requestId: from?.requestId ?? randomUUID(),
      asker: change.asker,
      topic: "change",
      text,
      channel: from?.channel ?? "system",
      // الهاتف هو المثبت في الحساب دائماً، فلا يتصل الموظف برقم من طلب
      subject: await aboutShipment(tx, row, {
        asker: change.asker,
        name: from?.name ?? null,
        phone: null,
      }),
      chosen: "urgent",
      openedBy: actor,
    });
  });
}
