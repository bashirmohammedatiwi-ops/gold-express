/** التذاكر: التالية لمن يعمل عليها، والقوائم وأعدادها، وملف كل تذكرة */
import {
  maskPhone,
  type NextTicket,
  TICKET_VIEW_CODES,
  type Ticket,
  type TicketCounts,
  type TicketDetail,
  type TicketView,
  type ticketListQuery,
} from "@dahab/shared";
import { and, asc, desc, eq, gt, gte, isNotNull, isNull, lt, or, type SQL, sql } from "drizzle-orm";
import type { z } from "zod";
import { type Db, elevated, onlyRow, type Tx } from "../../db/client.ts";
import { cases, merchants, shipments, ticketEvents, tickets } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { notFound } from "../../lib/errors.ts";
import { PAGE, pageOf } from "../../lib/page.ts";
import { findPerson } from "../../lib/people.ts";
import { branchNameOf } from "../../lib/scope.ts";
import { casesInScope } from "../cases/case-rules.ts";
import { evidenceOf } from "../photos/photo-links.ts";
import type { TicketRow } from "./ticket-file.ts";
import { stepsFor, ticketsInScope } from "./ticket-rules.ts";

type Query = z.output<typeof ticketListQuery>;
const RATED_DAYS = 30;

// شرط الإغلاق الصريح يتيح فهرس التذاكر الحية عند تحديد الفرع.
const IS_LATE = and(
  isNull(tickets.closedAt),
  eq(tickets.status, "open"),
  lt(tickets.dueAt, sql`now()`),
);
/** تنتظره هو، والأقرب موعداً أولاً */
const waitsFor = (actor: Actor) => and(eq(tickets.ownerId, actor.id), eq(tickets.status, "open"));

const viewOf = (actor: Actor, view: TicketView): SQL | undefined => {
  switch (view) {
    case "mine":
      return waitsFor(actor);
    case "open":
      return eq(tickets.status, "open");
    case "waiting":
      return and(sql`${tickets.status} in ('waiting', 'solved')`, isNull(tickets.closedAt));
    case "in_case":
      return and(eq(tickets.status, "in_case"), isNull(tickets.closedAt));
    case "bad":
      return and(eq(tickets.rating, "bad"), isNull(tickets.reviewedAt));
    case "closed":
      return isNotNull(tickets.closedAt);
  }
};

export class TicketViewService {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  next(actor: Actor): Promise<NextTicket> {
    return this.#db.asActor(actor, async (tx) => {
      const [row] = await tx
        .select({ id: tickets.id })
        .from(tickets)
        .where(waitsFor(actor))
        .orderBy(asc(tickets.dueAt), asc(tickets.id))
        .limit(1);
      const { done } = onlyRow(
        await tx
          .select({ done: sql<number>`count(distinct ${ticketEvents.ticketId})::int` })
          .from(ticketEvents)
          .where(
            and(
              eq(ticketEvents.actorId, actor.id),
              sql`${ticketEvents.kind} in ('solve', 'to_case', 'to_follow_up')`,
              sql`${ticketEvents.at} >= date_trunc('day', now() at time zone 'Asia/Baghdad')
                at time zone 'Asia/Baghdad'`,
            ),
          ),
      );
      return {
        ticket: row ? await detailOf(tx, actor, row.id) : null,
        mine: await tx.$count(tickets, waitsFor(actor)),
        doneToday: done,
      };
    });
  }

  get(actor: Actor, id: number): Promise<TicketDetail> {
    return this.#db.asActor(actor, (tx) => detailOf(tx, actor, id));
  }

  list(actor: Actor, query: Query, size = PAGE) {
    return this.#db.asActor(actor, async (tx) => {
      // ما ينتظرنا أقربه موعداً، وغيره أحدثه
      const byDue = query.view === "mine" || query.view === "open";
      const rows = await rowsWhere(tx, and(ticketsInScope(actor), filtersOf(actor, query)), {
        order: byDue ? [asc(tickets.dueAt), asc(tickets.id)] : [desc(tickets.id)],
        after: query.cursor ? afterCursor(query.cursor, byDue) : undefined,
        limit: size + 1,
      });
      const page = pageOf(
        rows,
        ({ row }) => (byDue ? `${row.dueAt.toISOString()}_${row.id}` : String(row.id)),
        size,
      );
      return { ...page, items: page.items.map((found) => ticketOf(actor, found)) };
    });
  }

  counts(actor: Actor, branchId: number | undefined): Promise<TicketCounts> {
    return this.#db.asActor(actor, async (tx) => {
      const here = and(
        ticketsInScope(actor),
        branchId ? eq(tickets.branchId, branchId) : undefined,
      );
      const count = (condition: SQL | undefined) =>
        sql<number>`count(*) filter (where ${condition})::int`;
      const live = onlyRow(
        await tx
          .select({
            mine: count(viewOf(actor, "mine")),
            open: count(viewOf(actor, "open")),
            waiting: count(viewOf(actor, "waiting")),
            in_case: count(viewOf(actor, "in_case")),
            late: count(IS_LATE),
          })
          .from(tickets)
          .where(and(here, isNull(tickets.closedAt))),
      );
      const since = new Date(Date.now() - RATED_DAYS * 86_400_000);
      const ended = onlyRow(
        await tx
          .select({
            closed: sql<number>`count(*)::int`,
            good: count(eq(tickets.rating, "good")),
            bad: count(eq(tickets.rating, "bad")),
          })
          .from(tickets)
          .where(and(here, gte(tickets.closedAt, since))),
      );
      const { late, ...views } = live;
      const all = {
        ...views,
        closed: ended.closed,
        bad: await tx.$count(tickets, and(here, viewOf(actor, "bad"))),
      };
      return {
        views: Object.fromEntries(
          TICKET_VIEW_CODES.map((view) => [view, all[view]]),
        ) as TicketCounts["views"],
        late,
        rated: { good: ended.good, bad: ended.bad },
      };
    });
  }
}

const filtersOf = (actor: Actor, query: Query): SQL | undefined =>
  and(
    viewOf(actor, query.view),
    query.branchId ? eq(tickets.branchId, query.branchId) : undefined,
    query.topic ? eq(tickets.topic, query.topic) : undefined,
    query.late ? IS_LATE : undefined,
    query.number ? eq(shipments.number, query.number) : undefined,
  );

function afterCursor(cursor: string, byDue: boolean): SQL | undefined {
  if (!byDue) return lt(tickets.id, Number.parseInt(cursor, 10) || 0);
  const [time = "", id = ""] = cursor.split("_");
  const at = new Date(time);
  // مؤشر لم يصدر منا: لا صفوف بعده
  if (Number.isNaN(at.getTime())) return sql`false`;
  return or(
    gt(tickets.dueAt, at),
    and(eq(tickets.dueAt, at), gt(tickets.id, Number.parseInt(id, 10) || 0)),
  );
}

const rowsWhere = (
  tx: Tx,
  where: SQL | undefined,
  { order = [], after, limit }: { order?: SQL[]; after?: SQL | undefined; limit: number },
) =>
  tx
    .select({ row: tickets, number: shipments.number, branchName: branchNameOf(tickets.branchId) })
    .from(tickets)
    .leftJoin(shipments, eq(shipments.id, tickets.shipmentId))
    .where(and(where, after))
    .orderBy(...order)
    .limit(limit);
type Found = Awaited<ReturnType<typeof rowsWhere>>[number];

const ticketOf = (actor: Actor, { row, number, branchName }: Found): Ticket => ({
  id: row.id,
  topic: row.topic,
  priority: row.priority,
  status: row.status,
  channel: row.channel,
  asker: row.asker,
  askerName: row.askerName,
  branchName,
  number,
  text: row.text,
  ownerName: row.ownerName,
  isMine: row.ownerId === actor.id,
  dueAt: row.status === "open" ? row.dueAt.toISOString() : null,
  openedAt: row.openedAt.toISOString(),
  closedAt: row.closedAt?.toISOString() ?? null,
  caseId: row.caseId,
  rating: row.rating,
});

async function detailOf(tx: Tx, actor: Actor, id: number): Promise<TicketDetail> {
  // لا نرفق ببيانات قديمة رقم حدث أضيف بعد قراءتها فيُقبل رد على نسخة لم يرها الموظف.
  const events = await eventsOf(tx, actor, id);
  const [found] = await rowsWhere(tx, and(ticketsInScope(actor), eq(tickets.id, id)), { limit: 1 });
  if (!found) throw notFound("التذكرة");
  const { row } = found;
  return {
    ...ticketOf(actor, found),
    merchantName: await merchantName(tx, row),
    about: await personIn(tx, row),
    openedByName: row.openedByName,
    opensCase: await opensCase(tx, actor, row),
    payoutId: row.payoutId,
    outcome: row.outcome,
    phone: maskPhone(row.phone),
    shipment: await shipmentOf(tx, row),
    events,
    photos: await evidenceOf(tx, { ticketId: id }),
    steps: stepsFor(actor, row),
  };
}

const opensCase = async (tx: Tx, actor: Actor, { caseId }: TicketRow): Promise<boolean> =>
  caseId !== null && (await tx.$count(cases, and(casesInScope(actor), eq(cases.id, caseId)))) > 0;

async function personIn(tx: Tx, { aboutId }: TicketRow): Promise<TicketDetail["about"]> {
  if (aboutId === null) return null;
  const person = await elevated(tx, () => findPerson(tx, aboutId, undefined));
  return person ? { id: person.id, name: person.fullName, role: person.role } : null;
}

/** قد يكون التاجر في فرع آخر لا يراه الموظف. يرى اسمه وحده */
async function merchantName(tx: Tx, { merchantId }: TicketRow): Promise<string | null> {
  if (merchantId === null) return null;
  const rows = await elevated(tx, () =>
    tx.select({ name: merchants.name }).from(merchants).where(eq(merchants.id, merchantId)),
  );
  return onlyRow(rows).name;
}

async function shipmentOf(tx: Tx, { shipmentId }: TicketRow): Promise<TicketDetail["shipment"]> {
  if (shipmentId === null) return null;
  const [row] = await tx
    .select({
      number: shipments.number,
      status: shipments.status,
      direction: shipments.direction,
      currentBranchName: branchNameOf(shipments.currentBranchId),
      nextBranchName: branchNameOf(shipments.nextBranchId),
      courierName: shipments.courierName,
      postponedTo: shipments.postponedTo,
      changedAt: shipments.statusChangedAt,
    })
    .from(shipments)
    .where(eq(shipments.id, shipmentId));
  return row ? { ...row, changedAt: row.changedAt.toISOString() } : null;
}

const eventsOf = async (tx: Tx, actor: Actor, ticketId: number): Promise<TicketDetail["events"]> =>
  (
    await tx
      .select({
        id: ticketEvents.id,
        at: ticketEvents.at,
        kind: ticketEvents.kind,
        actorName: ticketEvents.actorName,
        note: ticketEvents.note,
      })
      .from(ticketEvents)
      .innerJoin(tickets, eq(tickets.id, ticketEvents.ticketId))
      .where(and(eq(ticketEvents.ticketId, ticketId), ticketsInScope(actor)))
      .orderBy(asc(ticketEvents.id))
  ).map(({ id, at, kind, actorName, note }) => ({
    id,
    at: at.toISOString(),
    kind,
    actorName,
    note,
  }));
