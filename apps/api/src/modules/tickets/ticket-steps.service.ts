/** العمل على التذكرة: تسجيل مكالمة، وجواب، وسؤال، وقضية، ومتابعة، وإغلاق بتأكيد صاحبها */
import {
  type AuditAction,
  type CasePerson,
  simplify,
  type TicketBody,
  type TicketOpened,
  type TicketStep,
  type TicketStepBody,
  type TicketStepExpectations,
  topicOf,
} from "@dahab/shared";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import type { Db, Tx } from "../../db/client.ts";
import { roles, ticketEvents, tickets, users } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { AppError, forbidden, invalidField, notFound } from "../../lib/errors.ts";
import { findPerson } from "../../lib/people.ts";
import { escapeLike, usersInScope } from "../../lib/scope.ts";
import { noticeRepeated } from "./repeated.ts";
import {
  addEvent,
  backToUs,
  lockTicket,
  openTicket,
  saveTicket,
  type TicketRow,
} from "./ticket-file.ts";
import {
  answered,
  assign,
  confirm,
  raise,
  reopen,
  reply,
  retopic,
  theirTurn,
  toCase,
  toFollowUp,
} from "./ticket-moves.ts";
import { canOwn, stepsFor, ticketsInScope } from "./ticket-rules.ts";
import { type Subject, subjectOf } from "./ticket-subject.ts";

const MOST_COLLEAGUES = 200;
// يعرض المنتقي ثلاثين اسماً، والاسم التالي يعني أن عليه تضييق البحث.
const SEARCH_COLLEAGUES = 31;

// كما يطابق منتقي التحويل: كل كلمة في الاسم أو الدور، بأي ترتيب.
const plain = (text: string) =>
  simplify(text.replace(/[ـً-ٰٟ]/g, ""))
    .replaceAll("ؤ", "و")
    .replace(/[ئی]/g, "ي")
    .replaceAll("ک", "ك");
const LETTERS = "أإآةى٫٬ؤئیک٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹";
function matchingColleagues(q: string | undefined) {
  if (!q) return undefined;
  const terms = [...new Set(plain(q).split(/\s+/).filter(Boolean))];
  if (!terms.length) return undefined;
  const words = sql`translate(regexp_replace(${users.fullName} || ' ' || ${roles.label}, '[ـً-ٰٟ]', '', 'g'), ${LETTERS}, ${plain(LETTERS)})`;
  const patterns = terms.map((term) => sql`${`%${escapeLike(term)}%`}`);
  return sql`${words} ilike all(array[${sql.join(patterns, sql`, `)}])`;
}

/** ما يدخل سجل التغييرات. البقية في سجل التذكرة وحده */
const AUDITED: Partial<Record<TicketStep, AuditAction>> = {
  assign: "ticket.assigned",
  reopen: "ticket.reopened",
};

export class TicketStepsService {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  /** مكالمة سجلها موظف */
  open(actor: Actor, body: TicketBody, meta: RequestMeta): Promise<TicketOpened> {
    return this.#db.asActor(actor, async (tx) => {
      if (body.expectedUserId !== undefined && body.expectedUserId !== actor.id)
        throw new AppError(409, "work_changed", "تغيّر حساب الموظف. افتح نموذج المكالمة من جديد.");
      // حتى عند الإعادة لا نرجع تذكرة إن خرج مصدر المكالمة من نطاق الموظف.
      const subject = await subjectOf(tx, actor, body);
      const { requestId, asker, topic, text, priority: chosen } = body;
      const person = body.aboutId
        ? await findPerson(tx, body.aboutId, usersInScope(actor))
        : undefined;
      if (body.aboutId && !person) throw invalidField("aboutId", "اختر شخصاً يعمل في فروعك");
      const opened = await openTicket(tx, {
        ...{ requestId, asker, topic, text, chosen, subject, person },
        channel: "phone",
        openedBy: actor,
      });
      if (!opened) return this.#openedBefore(tx, actor, body, subject);
      await noticeRepeated(tx, opened);
      await writeAudit(tx, meta, {
        actor,
        action: "ticket.opened",
        entity: { id: opened.id, label: topicOf(topic).label },
        branchId: opened.branchId,
        isPrivate: opened.isPrivate,
      });
      return openedOf(opened);
    });
  }

  step(actor: Actor, id: number, input: TicketStepBody, meta: RequestMeta): Promise<void> {
    return this.#db.asActor(actor, async (tx) => {
      // لا تدخل توقعات الشاشة في سجل الإسناد وإعادة الفتح.
      const { expectedUserId, expectedIsMine, expectedEventId, ...body } = input;
      const row = await lockForStep(tx, actor, id, {
        expectedUserId,
        expectedIsMine,
        expectedEventId,
      });
      await this.stepLocked(tx, actor, row, body, meta);
    });
  }

  /** صف قفله lockForStep. يطبّق اقتراح المساعد في معاملة الحكم عليه نفسها. */
  async stepLocked(tx: Tx, actor: Actor, row: TicketRow, body: TicketStepBody, meta: RequestMeta) {
    const { id } = row;
    if (!stepsFor(actor, row).includes(body.step)) {
      if (row.status === "closed") {
        throw new AppError(409, "ticket_closed", "أُغلقت هذه التذكرة");
      }
      throw forbidden("هذه الخطوة ليست لك في هذه التذكرة الآن");
    }
    await take(tx, actor, row, body);
    const action = AUDITED[body.step];
    if (!action) return;
    await writeAudit(tx, meta, {
      actor,
      action,
      entity: { id, label: topicOf(row.topic).label },
      branchId: row.branchId,
      isPrivate: row.isPrivate,
      after: { ...body },
    });
  }

  /** لمن يتصل. الكشف يُسجل */
  phone(
    actor: Actor,
    id: number,
    meta: RequestMeta,
    expectedIsMine?: boolean,
  ): Promise<{ phone: string }> {
    return this.#db.asActor(actor, async (tx) => {
      const row = await lockVisible(tx, actor, id);
      if (row.closedAt !== null) throw new AppError(409, "ticket_closed", "أُغلقت هذه التذكرة");
      if (stepsFor(actor, row).length === 0) throw forbidden();
      if (expectedIsMine !== undefined && expectedIsMine !== (row.ownerId === actor.id))
        throw new AppError(409, "ticket_changed", "تغيّر إسناد التذكرة. راجعها قبل كشف الهاتف.");
      await writeAudit(tx, meta, {
        actor,
        action: "ticket.phone_revealed",
        isPrivate: row.isPrivate,
        entity: { id, label: row.askerName },
        branchId: row.branchId,
      });
      return { phone: row.phone };
    });
  }

  /** من يصلح أن تُعطى له */
  colleagues(actor: Actor, id: number, q?: string, selectedId?: string): Promise<CasePerson[]> {
    return this.#db.asActor(actor, async (tx) => {
      const [row] = await tx
        .select()
        .from(tickets)
        .where(and(eq(tickets.id, id), ticketsInScope(actor)));
      if (!row) throw notFound("التذكرة");
      if (!stepsFor(actor, row).includes("assign"))
        throw forbidden("لا يمكنك تحويل هذه التذكرة الآن");
      return tx
        .select({ id: users.id, name: users.fullName, role: roles.label })
        .from(users)
        .innerJoin(roles, eq(roles.key, users.role))
        .where(and(canOwn(actor, row), matchingColleagues(q)))
        .orderBy(
          ...(selectedId ? [desc(eq(users.id, selectedId))] : []),
          asc(users.fullName),
          asc(users.id),
        )
        .limit(q === undefined ? MOST_COLLEAGUES : SEARCH_COLLEAGUES);
    });
  }

  async #openedBefore(
    tx: Tx,
    actor: Actor,
    body: TicketBody,
    subject: Subject,
  ): Promise<TicketOpened> {
    const [row] = await tx
      .select()
      .from(tickets)
      .where(
        and(
          eq(tickets.requestId, body.requestId),
          eq(tickets.openedBy, actor.id),
          eq(tickets.channel, "phone"),
          ticketsInScope(actor),
        ),
      );
    // الموضوع والأولوية قد يعدلهما الفريق لاحقاً، فنطابق بيانات المكالمة الثابتة.
    if (
      !row ||
      row.asker !== body.asker ||
      row.merchantId !== subject.merchantId ||
      row.shipmentId !== subject.shipmentId ||
      row.text !== body.text ||
      row.phone !== subject.phone ||
      row.askerName !== subject.askerName ||
      row.branchId !== subject.branchId
    )
      throw new AppError(409, "request_reused", "رقم العملية مستعمل لعملية أخرى");
    return {
      ...openedOf(row),
      ...(row.repliedAt || row.status !== "open" ? { reviewStatus: true } : {}),
    };
  }
}

const openedOf = ({ id, priority, dueAt }: TicketRow): TicketOpened => ({
  id,
  priority,
  respondBy: dueAt.toISOString(),
});

export async function lockForStep(
  tx: Tx,
  actor: Actor,
  id: number,
  { expectedUserId, expectedIsMine, expectedEventId }: TicketStepExpectations,
): Promise<TicketRow> {
  const row = await lockVisible(tx, actor, id);
  if (expectedUserId !== undefined && expectedUserId !== actor.id)
    throw new AppError(409, "work_changed", "تغيّر حساب الموظف. افتح التذكرة من جديد.");
  if (expectedIsMine !== undefined && expectedIsMine !== (row.ownerId === actor.id))
    throw new AppError(409, "ticket_changed", "تغيّر إسناد التذكرة. راجعها قبل المتابعة.");
  if (expectedEventId !== undefined) {
    const [latest] = await tx
      .select({ id: ticketEvents.id })
      .from(ticketEvents)
      .where(eq(ticketEvents.ticketId, id))
      .orderBy(desc(ticketEvents.id))
      .limit(1);
    if (latest?.id !== expectedEventId)
      throw new AppError(409, "ticket_changed", "تغيّر سجل التذكرة. راجعه قبل المتابعة.");
  }
  return row;
}

async function lockVisible(tx: Tx, actor: Actor, id: number): Promise<TicketRow> {
  const [seen] = await tx
    .select({ id: tickets.id })
    .from(tickets)
    .where(and(eq(tickets.id, id), ticketsInScope(actor)));
  if (!seen) throw notFound("التذكرة");
  // ربما أصبحت شكوى خاصة أثناء انتظار القفل. نعيد فحص الرؤية بصلاحية الموظف نفسه.
  await lockTicket(tx, id);
  const [row] = await tx
    .select()
    .from(tickets)
    .where(and(eq(tickets.id, id), ticketsInScope(actor)));
  if (!row) throw notFound("التذكرة");
  return row;
}

async function take(tx: Tx, actor: Actor, row: TicketRow, body: TicketStepBody): Promise<void> {
  const { id } = row;
  const log = (note: string | null = null) => addEvent(tx, id, body.step, actor, note);
  const own = row.ownerId ? {} : { ownerId: actor.id, ownerName: actor.fullName };
  switch (body.step) {
    case "note":
      return log(body.note);
    case "take":
      await saveTicket(tx, id, { ownerId: actor.id, ownerName: actor.fullName });
      return log();
    case "solve":
      await saveTicket(tx, id, { ...own, ...answered(row), ...theirTurn("solved") });
      return log(body.note);
    case "ask":
      await saveTicket(tx, id, { ...own, ...answered(row), ...theirTurn("waiting") });
      return log(body.note);
    case "reply":
      return reply(tx, actor, row, body.note);
    case "answer":
      await backToUs(tx, row);
      return log(body.note);
    case "to_follow_up":
      return toFollowUp(tx, actor, row, body.note);
    case "to_case":
      return toCase(tx, actor, row, body);
    case "assign":
      return assign(tx, actor, row, body);
    case "retopic":
      return retopic(tx, actor, row, body.topic);
    case "raise":
      return raise(tx, actor, row, body);
    case "confirm":
      return confirm(tx, actor, row, body);
    case "reopen":
      return reopen(tx, actor, row, body.note);
    case "review":
      await saveTicket(tx, id, { reviewedAt: new Date() });
      return log(body.note);
  }
}
