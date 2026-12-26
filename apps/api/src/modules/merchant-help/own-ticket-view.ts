/** طلب التاجر كما يراه فريقه. القاعدة تختار ما يراه كل واحد منهم، وعملنا الداخلي عليه لا يصل إليهم */
import {
  MONEY_TOPICS,
  memberCan,
  OWN_TICKET_LINE_KINDS,
  type OwnTicket,
  type OwnTicketLine,
  type OwnTicketLineKind,
  type OwnTicketRow,
  type OwnTicketStep,
  PERSONAL_TOPICS,
  TICKET_REOPEN_DAYS,
} from "@dahab/shared";
import { and, asc, desc, eq, inArray, notInArray, or, type SQL } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { shipments, ticketEvents, tickets } from "../../db/schema/index.ts";
import type { Member } from "../../lib/member.ts";
import { photosOf } from "../photos/photo-links.ts";
import type { TicketRow } from "../tickets/ticket-file.ts";
import { titleOf } from "./own-problem.ts";

export const ticketsOfMember = (member: Member): SQL | undefined =>
  and(
    eq(tickets.merchantId, member.merchantId),
    eq(tickets.asker, "merchant"),
    memberCan(member, "money.use") ? undefined : notInArray(tickets.topic, [...MONEY_TOPICS]),
    memberCan(member, "shipments.read")
      ? undefined
      : or(inArray(tickets.topic, [...MONEY_TOPICS]), eq(tickets.openedByMember, member.id)),
    memberCan(member, "account.own")
      ? undefined
      : or(notInArray(tickets.topic, [...PERSONAL_TOPICS]), eq(tickets.openedByMember, member.id)),
  );

export interface Found {
  row: TicketRow;
  number: string | null;
  recipientName: string | null;
}

export async function ticketsWhere(
  tx: Tx,
  member: Member,
  where: SQL | undefined,
  limit: number,
): Promise<Found[]> {
  const rows = await tx
    .select()
    .from(tickets)
    .where(and(ticketsOfMember(member), where))
    .orderBy(desc(tickets.id))
    .limit(limit);
  const ids = rows.flatMap(({ shipmentId }) => shipmentId ?? []);
  // المحاسب يرى رقم الشحنة واسم صاحبها في الكشف، ولا يرى الشحنة نفسها
  const about = ids.length > 0 ? await elevated(tx, () => namesOf(tx, ids)) : [];
  const byId = new Map(about.map(({ id, ...rest }) => [id, rest]));
  return rows.map((row) => {
    const shipment = byId.get(row.shipmentId ?? 0);
    return {
      row,
      number: shipment?.number ?? null,
      recipientName: shipment?.recipientName ?? null,
    };
  });
}
export const namesOf = (tx: Tx, ids: number[]) =>
  tx
    .select({
      id: shipments.id,
      number: shipments.number,
      recipientName: shipments.recipientName,
    })
    .from(shipments)
    .where(inArray(shipments.id, ids));

export const toOwnRow = ({ row, number, recipientName }: Found): OwnTicketRow => ({
  id: row.id,
  title: titleOf(row.topic),
  status: row.status,
  number,
  recipientName,
  payoutId: row.payoutId,
  openedAt: row.openedAt.toISOString(),
  byName: row.openedByMember === null ? null : row.openedByName,
});

export async function toOwnTicket(tx: Tx, found: Found): Promise<OwnTicket> {
  const { row } = found;
  return {
    ...toOwnRow(found),
    replyBy: row.status === "open" ? row.dueAt.toISOString() : null,
    isReplied: row.repliedAt !== null,
    rating: row.rating,
    lines: await linesOf(tx, row.id),
    photos: await photosOf(tx, { ticketId: row.id }),
    steps: ownStepsFor(row),
  };
}

const isRecent = ({ closedAt }: TicketRow): boolean =>
  closedAt !== null && Date.now() - closedAt.getTime() < TICKET_REOPEN_DAYS * 86_400_000;

export function ownStepsFor(row: TicketRow): OwnTicketStep[] {
  if (row.status === "closed") return isRecent(row) ? ["reopen"] : [];
  return row.status === "solved" ? ["confirm", "answer"] : ["answer"];
}

/** ما كُتب ليقرأه. البقية تصل بلا ما كتبه الموظف عنها */
const SAID_TO_HIM: readonly OwnTicketLineKind[] = ["reply", "ask", "solve"];

export async function linesOf(tx: Tx, ticketId: number): Promise<OwnTicketLine[]> {
  const rows = await tx
    .select()
    .from(ticketEvents)
    .where(
      and(
        eq(ticketEvents.ticketId, ticketId),
        inArray(ticketEvents.kind, [...OWN_TICKET_LINE_KINDS]),
      ),
    )
    .orderBy(asc(ticketEvents.id));
  return rows.map(({ id, at, memberId, actorName, note, ...row }) => {
    const kind = row.kind as OwnTicketLineKind;
    const isHis = memberId !== null;
    return {
      id,
      at: at.toISOString(),
      kind,
      byName: isHis ? actorName : null,
      note: isHis || SAID_TO_HIM.includes(kind) ? note : null,
    };
  });
}
