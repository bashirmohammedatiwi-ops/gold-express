/**
 * ما يفعله الوقت في التذاكر: مهلة انتهت فتنتقل إلى من فوق صاحبها، وصاحب عمل غادر،
 * وقضية أُغلقت فيُخبر صاحبها، وصاحب لم يرد فتُغلق. كل صف في معاملته ويُفحص بعد قفله.
 */
import { CASE_OUTCOMES, ESCALATION_LEVELS, TICKET_QUIET_HOURS, TOP_LEVEL } from "@dahab/shared";
import { and, asc, eq, gt, isNotNull, isNull, lt, not, type SQL, sql } from "drizzle-orm";
import type { Db, Tx } from "../../db/client.ts";
import { onlyRow } from "../../db/client.ts";
import { cases, tickets } from "../../db/schema/index.ts";
import { allOf, BATCH, drain } from "../../lib/in-turn.ts";
import { worksAt } from "../../lib/owners.ts";
import {
  addEvent,
  backToUs,
  dueOf,
  lockTicket,
  postAt,
  saveTicket,
  type TicketRow,
} from "./ticket-file.ts";

const OWNER_LEFT = and(
  isNull(tickets.closedAt),
  isNotNull(tickets.ownerId),
  not(worksAt(tickets.ownerId, "tickets.work", [tickets.branchId])),
);
const LATE = and(
  eq(tickets.status, "open"),
  lt(tickets.dueAt, sql`now()`),
  lt(tickets.level, TOP_LEVEL),
);
const CASE_CLOSED = and(
  eq(tickets.status, "in_case"),
  sql`exists (select 1 from ${cases} where ${cases.id} = ${tickets.caseId}
    and ${cases.closedAt} is not null)`,
);
const QUIET = and(
  isNull(tickets.closedAt),
  lt(tickets.quietSince, sql`now() - make_interval(hours => ${TICKET_QUIET_HOURS})`),
);

export async function ticketClock(db: Db): Promise<void> {
  await allOf(
    () => each(db, OWNER_LEFT, passToAnother),
    () => each(db, CASE_CLOSED, tellResult),
    () => each(db, QUIET, closeSilent),
    () => each(db, LATE, escalate),
  );
}

function each(
  db: Db,
  where: SQL | undefined,
  act: (tx: Tx, row: TicketRow) => Promise<void>,
): Promise<void> {
  const page = (after: number) =>
    db.asSystem((tx) =>
      tx
        .select({ id: tickets.id })
        .from(tickets)
        .where(and(where, gt(tickets.id, after)))
        .orderBy(asc(tickets.id))
        .limit(BATCH),
    );
  return drain(page, ({ id }) =>
    db.asSystem(async (tx) => {
      const [still] = await tx
        .select({ id: tickets.id })
        .from(tickets)
        .where(and(eq(tickets.id, id), where))
        .for("update", { skipLocked: true });
      if (still) await act(tx, await lockTicket(tx, id));
    }),
  );
}

async function escalate(tx: Tx, row: TicketRow): Promise<void> {
  const post = await postAt(tx, { ...row, level: row.level + 1 });
  await saveTicket(tx, row.id, {
    ...post,
    dueAt: await dueOf(tx, { ...row, level: post.level }),
  });
  const to = [ESCALATION_LEVELS[post.level], post.ownerName].filter(Boolean).join("، ");
  await addEvent(tx, row.id, "escalated", null, to);
}

async function passToAnother(tx: Tx, row: TicketRow): Promise<void> {
  const post = await postAt(tx, { ...row, except: row.ownerId ? [row.ownerId] : [] });
  await saveTicket(tx, row.id, post);
  await addEvent(tx, row.id, "assigned", null, post.ownerName);
}

/** عليه أن يخبر صاحبها بما انتهت إليه */
async function tellResult(tx: Tx, row: TicketRow): Promise<void> {
  const { outcome, note } = onlyRow(
    await tx
      .select({ outcome: cases.outcome, note: cases.decisionNote })
      .from(cases)
      .where(eq(cases.id, row.caseId ?? 0)),
  );
  await backToUs(tx, row);
  const result = [outcome && CASE_OUTCOMES[outcome], note].filter(Boolean).join(": ");
  await addEvent(tx, row.id, "case_closed", null, result);
}

async function closeSilent(tx: Tx, row: TicketRow): Promise<void> {
  await saveTicket(tx, row.id, {
    status: "closed",
    quietSince: null,
    closedAt: new Date(),
    outcome: "silent",
  });
  await addEvent(tx, row.id, "silent", null);
}
