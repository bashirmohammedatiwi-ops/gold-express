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
  TOP_LEVEL,
  ticketPriority,
} from "@dahab/shared";
import { eq, sql } from "drizzle-orm";
import { elevated, onlyRow, type Tx } from "../../db/client.ts";
import { ticketEvents, tickets, urgentWords, users } from "../../db/schema/index.ts";
import type { Signer } from "../../lib/actor.ts";
import { findOwner } from "../../lib/owners.ts";
import type { Person } from "../../lib/people.ts";
import { dueAt } from "../../lib/workplace.ts";
import type { Subject } from "./ticket-subject.ts";

export type TicketRow = typeof tickets.$inferSelect;
type Values = typeof tickets.$inferInsert;
/** null للنظام نفسه */
export type Who = Signer | null;

/** الطارئ يتابعه مدير من أول لحظة */
const MANAGER_LEVEL = 1;
export const startLevel = ({ priority, isPrivate }: Pick<TicketRow, "priority" | "isPrivate">) => {
  if (isPrivate) return TOP_LEVEL;
  return priority === "emergency" ? MANAGER_LEVEL : 0;
};

/** يُنادى بصلاحية النظام */
export const postAt = (
  tx: Tx,
  {
    branchId,
    level,
    aboutId,
    isPrivate,
    except = [],
  }: Pick<TicketRow, "branchId" | "level" | "aboutId" | "isPrivate"> & { except?: string[] },
) =>
  findOwner(tx, {
    branchId,
    level: isPrivate ? TOP_LEVEL : level,
    except: [aboutId, ...except],
    permissionAt: (at) => (at === 0 ? "tickets.work" : "cases.decide"),
    load: sql`(select count(*) from ${tickets}
      where ${tickets.ownerId} = ${users.id} and ${tickets.closedAt} is null)`,
  });

/** أول رد، ثم الحل. كل درجة تصعيد لها نصف مهلة ما قبلها */
export function dueOf(
  tx: Tx,
  { branchId, priority, isPrivate, repliedAt, level }: Pick<TicketRow, Timed>,
): Promise<Date> {
  const { respond, solve } = TICKET_PRIORITIES[priority];
  const above = Math.max(0, level - startLevel({ priority, isPrivate }));
  return dueAt(tx, branchId, halved(repliedAt ? solve : respond, above));
}
type Timed = "branchId" | "priority" | "isPrivate" | "repliedAt" | "level";

/** الشكوى تُخفى عمن هي عليه، والتي على مدير تصل إلى الإدارة مباشرة */
export const hiddenFrom = (person: Person | undefined) => ({
  aboutId: person?.id ?? null,
  aboutName: person?.fullName ?? null,
  isPrivate: person?.isManager ?? false,
});

interface NewTicket extends Pick<TicketBody, "requestId" | "asker" | "topic" | "text"> {
  channel: TicketChannel;
  subject: Subject;
  chosen: TicketPriority | null;
  /** من عليه الشكوى */
  person?: Person | undefined;
  /** لا نعرف على من الشكوى، فلا تصل إلى فرعه قبل أن تعرفه الإدارة */
  isUnnamed?: boolean;
  payoutId?: number | null;
  /** الموظف الذي سجلها، أو من كتبها من فريق التاجر. null إذا كتبها النظام */
  openedBy: Who;
}

/** null إذا وصل الطلب نفسه قبلها */
export async function openTicket(tx: Tx, about: NewTicket): Promise<TicketRow | null> {
  const { requestId, asker, topic, text, channel, subject, chosen, person, openedBy } = about;
  const { isUnnamed = false, payoutId = null } = about;
  const words = await tx.select().from(urgentWords);
  const priority = ticketPriority(
    { topic, chosen, text },
    words.map(({ word }) => word),
  );
  const { branchId } = subject;
  const hidden = { ...hiddenFrom(person), ...(isUnnamed && { isPrivate: true }) };
  const level = startLevel({ priority, isPrivate: hidden.isPrivate });
  return elevated(tx, async () => {
    const post = await postAt(tx, { branchId, level, ...hidden });
    const [row] = await tx
      .insert(tickets)
      .values({
        ...subject,
        ...post,
        ...hidden,
        requestId,
        payoutId,
        channel,
        asker,
        topic,
        text,
        priority,
        dueAt: await dueOf(tx, { branchId, priority, ...hidden, repliedAt: null, level }),
        openedBy: openedBy?.id ?? null,
        openedByMember: openedBy?.memberId ?? null,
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
      memberId: actor?.memberId ?? null,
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
