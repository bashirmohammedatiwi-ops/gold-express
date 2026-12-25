/**
 * ملف التذكرة: فتحها، وما يُكتب فيها، ومن يستلمها. تُكتب كلها بصلاحية النظام بعد فحوص الخدمة،
 * لأن التذكرة قد تكون لفرع غير فرع من سجل المكالمة.
 */
import {
  halved,
  TICKET_PRIORITIES,
  type TicketBody,
  type TicketChannel,
  type TicketEventKind,
  type TicketPriority,
  ticketPriority,
} from "@dahab/shared";
import { eq, sql } from "drizzle-orm";
import { elevated, onlyRow, type Tx } from "../../db/client.ts";
import { ticketEvents, tickets, urgentWords, users } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { findOwner } from "../../lib/owners.ts";
import { dueAt } from "../../lib/workplace.ts";
import type { Subject } from "./ticket-subject.ts";

export type TicketRow = typeof tickets.$inferSelect;
type Values = typeof tickets.$inferInsert;
/** null للنظام نفسه */
export type Who = Pick<Actor, "id" | "fullName"> | null;

/** الطارئ يتابعه مدير من أول لحظة */
const MANAGER_LEVEL = 1;
export const startLevel = (priority: TicketPriority): number =>
  priority === "emergency" ? MANAGER_LEVEL : 0;

/** يُنادى بصلاحية النظام */
export const postAt = (
  tx: Tx,
  { branchId, level, except = [] }: Pick<TicketRow, "branchId" | "level"> & { except?: string[] },
) =>
  findOwner(tx, {
    branchId,
    level,
    except,
    permissionAt: (at) => (at === 0 ? "tickets.work" : "cases.decide"),
    load: sql`(select count(*) from ${tickets}
      where ${tickets.ownerId} = ${users.id} and ${tickets.closedAt} is null)`,
  });

/** أول رد، ثم الحل. كل درجة تصعيد لها نصف مهلة ما قبلها */
export function dueOf(
  tx: Tx,
  { branchId, priority, repliedAt, level }: Pick<TicketRow, Timed>,
): Promise<Date> {
  const { respond, solve } = TICKET_PRIORITIES[priority];
  const above = Math.max(0, level - startLevel(priority));
  return dueAt(tx, branchId, halved(repliedAt ? solve : respond, above));
}
type Timed = "branchId" | "priority" | "repliedAt" | "level";

interface NewTicket extends Pick<TicketBody, "requestId" | "asker" | "topic" | "text"> {
  channel: TicketChannel;
  subject: Subject;
  chosen: TicketPriority | null;
  /** الموظف الذي سجلها. null إذا كتبها صاحبها */
  openedBy: Who;
}

/** null إذا وصل الطلب نفسه قبلها */
export async function openTicket(tx: Tx, about: NewTicket): Promise<TicketRow | null> {
  const { requestId, asker, topic, text, channel, subject, chosen, openedBy } = about;
  const words = await tx.select().from(urgentWords);
  const priority = ticketPriority(
    { topic, chosen, text },
    words.map(({ word }) => word),
  );
  const { branchId } = subject;
  return elevated(tx, async () => {
    const post = await postAt(tx, { branchId, level: startLevel(priority) });
    const [row] = await tx
      .insert(tickets)
      .values({
        ...subject,
        ...post,
        requestId,
        channel,
        asker,
        topic,
        text,
        priority,
        dueAt: await dueOf(tx, {
          branchId,
          priority,
          repliedAt: null,
          level: startLevel(priority),
        }),
        openedBy: openedBy?.id ?? null,
        openedByName: openedBy?.fullName ?? null,
      })
      .onConflictDoNothing({ target: tickets.requestId })
      .returning();
    if (!row) return null;
    await addEvent(tx, row.id, "opened", openedBy, text);
    return row;
  });
}

export async function addEvent(
  tx: Tx,
  ticketId: number,
  kind: TicketEventKind,
  actor: Who,
  note: string | null = null,
): Promise<void> {
  await elevated(tx, () =>
    tx.insert(ticketEvents).values({
      ticketId,
      kind,
      actorId: actor?.id ?? null,
      actorName: actor?.fullName ?? null,
      note,
    }),
  );
}

export async function saveTicket(tx: Tx, id: number, values: Partial<Values>): Promise<void> {
  await elevated(tx, () => tx.update(tickets).set(values).where(eq(tickets.id, id)));
}

/** يقفلها بعد أن رآها المستخدم في نطاقه */
export const lockTicket = async (tx: Tx, id: number): Promise<TicketRow> =>
  onlyRow(
    await elevated(tx, () => tx.select().from(tickets).where(eq(tickets.id, id)).for("update")),
  );

/** عاد الدور علينا، ومعه مهلة جديدة */
export async function backToUs(
  tx: Tx,
  row: TicketRow,
  values: Partial<Values> = {},
): Promise<void> {
  await saveTicket(tx, row.id, {
    ...values,
    status: "open",
    quietSince: null,
    dueAt: await elevated(tx, () => dueOf(tx, row)),
  });
}
