/** بلاغ الزبون من صفحة شحنته: تذكرة عند فرع التوصيل، ومعها قضيتها إذا كانت مطالبة */
import {
  CUSTOMER_PROBLEM_KINDS,
  type CustomerProblemKind,
  customerProblemOf,
  daysBetween,
  FINAL_STATUSES,
  isoDayOf,
  PERSONAL_TOPICS,
  problemsFor,
  TRACK_NOTES_PER_DAY,
  TRACK_REPORT_LABELS,
  TRACK_REPORTS_PER_DAY,
  type TrackReport,
  type TrackReportBody,
  type TrackStepBody,
} from "@dahab/shared";
import { and, count, desc, eq, gt, inArray, isNull, ne, notInArray, or, sql } from "drizzle-orm";
import type { Tx } from "../../db/client.ts";
import { cases, ticketEvents, tickets } from "../../db/schema/index.ts";
import type { RequestMeta } from "../../lib/actor.ts";
import { type AuditEvent, writeAudit } from "../../lib/audit.ts";
import { AppError, invalidField, notFound } from "../../lib/errors.ts";
import { findPerson } from "../../lib/people.ts";
import { addEvent as addCaseEvent } from "../cases/case-file.ts";
import { linesOf } from "../merchant-help/own-ticket-view.ts";
import type { ShipmentRow } from "../shipments/shipment-row.ts";
import { openClaim, ownStepsFor, saidBefore, takeOwnerStep } from "../tickets/owner-steps.ts";
import { noticeRepeated } from "../tickets/repeated.ts";
import {
  addEvent,
  backToUs,
  lockTicket,
  openTicket,
  type TicketRow,
} from "../tickets/ticket-file.ts";
import { aboutShipment } from "../tickets/ticket-subject.ts";
import { signerOf } from "./tracked.ts";

/** ما يظهر في الصفحة من بلاغات. الأقدم عند المتابعة */
const MOST = 10;
const HIDDEN = [...PERSONAL_TOPICS];
const LAST_DAY = sql`now() - interval '24 hours'`;

const ofCustomer = ({ id }: ShipmentRow) =>
  and(eq(tickets.shipmentId, id), eq(tickets.asker, "customer"), ne(tickets.channel, "system"));

/** الشكوى على المندوب لا تظهر إلا في الهاتف الذي كتبها، فالمندوب يحمل الرابط على الملصق */
export async function reportsOf(
  tx: Tx,
  row: ShipmentRow,
  keys: readonly string[],
): Promise<TrackReport[]> {
  const isHis = inArray(tickets.requestId, [...keys]);
  const rows = await tx
    .select({ ticket: tickets, caseDueAt: cases.dueAt })
    .from(tickets)
    .leftJoin(cases, eq(cases.id, tickets.caseId))
    .where(and(ofCustomer(row), or(notInArray(tickets.topic, HIDDEN), isHis)))
    .orderBy(desc(tickets.id))
    .limit(MOST);
  return Promise.all(rows.map(({ ticket, caseDueAt }) => viewReport(tx, ticket, caseDueAt, keys)));
}

async function viewReport(
  tx: Tx,
  ticket: TicketRow,
  caseDueAt: Date | null,
  keys: readonly string[],
): Promise<TrackReport> {
  const { id, status, requestId } = ticket;
  const kind = CUSTOMER_PROBLEM_KINDS.find((one) => customerProblemOf(one).topic === ticket.topic);
  const isHis = keys.includes(requestId);
  const isOurTurn = status === "open" || status === "in_case";
  const replyBy = status === "in_case" ? caseDueAt : ticket.dueAt;
  return {
    id,
    title: kind ? customerProblemOf(kind).label : "طلبك عن هذه الشحنة",
    status: TRACK_REPORT_LABELS[status],
    isOver: status === "closed",
    openedAt: ticket.openedAt.toISOString(),
    replyBy: isOurTurn ? (replyBy?.toISOString() ?? null) : null,
    key: isHis ? requestId : null,
    next: kind && isOurTurn ? customerProblemOf(kind).next : null,
    lines: isHis
      ? (await linesOf(tx, id)).map(({ byName, ...line }) => ({ ...line, isOurs: byName === null }))
      : [],
    steps: isHis ? ownStepsFor(ticket) : [],
  };
}

/**
 * يرجع مفتاح البلاغ. طلب مفتوح عن الشيء نفسه هو المرجع، ويُضاف إليه ما كتبه. ومن يكتب من هاتف
 * آخر قد لا يكون الزبون، فلا يأخذ مفتاحه ولا يُحسب كلامه رداً من صاحبه.
 */
export async function report(
  tx: Tx,
  row: ShipmentRow,
  body: TrackReportBody,
  meta: RequestMeta,
): Promise<string | null> {
  const { requestId, problem } = body;
  if (await isSent(tx, row, requestId)) return requestId;
  assertOffered(row, problem);
  const { label, topic, claim, needsText } = customerProblemOf(problem);
  if (needsText && !body.text) throw invalidField("text", "اكتب ماذا حدث");
  const signer = signerOf(row);
  const same = problem === "courier" ? undefined : await sameOpen(tx, row, topic);
  if (same) {
    const note = body.text ?? label;
    if (!body.keys.includes(same.requestId)) {
      await addFromOutside(tx, row, same, note);
      return null;
    }
    if (!(await saidBefore(tx, signer, same.id, { step: "answer", note }))) {
      await assertNotFilling(tx, row, ["answer", "reopen"]);
      await takeOwnerStep(tx, signer, same, { step: "answer", note });
    }
    return same.requestId;
  }
  await assertNotFlooding(tx, row);
  const text = body.text ? `${label}: ${body.text}` : label;
  const person =
    problem === "courier" && row.courierId
      ? await findPerson(tx, row.courierId, undefined)
      : undefined;
  const opened = await openTicket(tx, {
    ...{ requestId, topic, text, person },
    ...{ asker: "customer", channel: "customer_page", chosen: null, openedBy: signer },
    subject: await aboutShipment(tx, row, { asker: "customer", name: null, phone: null }),
    isUnnamed: problem === "courier" && !person,
  });
  if (!opened) throw new AppError(409, "request_reused", "وصلنا هذا البلاغ. حدّث الصفحة لتراه");
  if (claim) await openClaim(tx, opened, row, { kind: claim, signer, text });
  await noticeRepeated(tx, opened);
  await writeAudit(tx, meta, {
    ...byCustomer(row, opened),
    action: "ticket.opened",
    entity: { id: opened.id, label },
  });
  return requestId;
}

export async function takeStep(
  tx: Tx,
  row: ShipmentRow,
  key: string,
  body: TrackStepBody,
  meta: RequestMeta,
): Promise<void> {
  const [found] = await tx
    .select({ id: tickets.id })
    .from(tickets)
    .where(and(ofCustomer(row), eq(tickets.requestId, key)));
  if (!found) throw notFound("البلاغ");
  const ticket = await lockTicket(tx, found.id);
  const signer = signerOf(row);
  const step = body.step === "confirm" ? { ...body, note: null } : body;
  if (await saidBefore(tx, signer, ticket.id, step)) return;
  if (!ownStepsFor(ticket).includes(step.step)) {
    throw new AppError(409, "ticket_moved", "تغيّر هذا البلاغ. حدّث الصفحة لترى أين وصل");
  }
  await assertNotFilling(tx, row, ["answer", "reopen"]);
  await takeOwnerStep(tx, signer, ticket, step);
  if (step.step !== "reopen") return;
  await writeAudit(tx, meta, {
    ...byCustomer(row, ticket),
    action: "ticket.reopened",
    entity: { id: ticket.id, label: row.number },
  });
}

const byCustomer = (
  row: ShipmentRow,
  { branchId, isPrivate }: TicketRow,
): Pick<AuditEvent, "actor" | "customerName" | "branchId" | "isPrivate"> => ({
  ...{ actor: null, customerName: signerOf(row).fullName, branchId, isPrivate },
});

function assertOffered(row: ShipmentRow, problem: CustomerProblemKind): void {
  const daysOver = FINAL_STATUSES.includes(row.status)
    ? daysBetween(isoDayOf(row.statusChangedAt), isoDayOf(new Date()))
    : null;
  const offered = problemsFor({
    ...{ status: row.status, hasCourier: row.courierId !== null, daysOver },
  });
  if (offered.includes(problem)) return;
  throw new AppError(409, "not_now", "هذا البلاغ ليس لحال الشحنة الآن. حدّث الصفحة");
}

/** يقرؤه موظفنا باسمه الصحيح ويتصل بالزبون. ولا يظهر في صفحة من فتح البلاغ */
async function addFromOutside(
  tx: Tx,
  row: ShipmentRow,
  ticket: TicketRow,
  note: string,
): Promise<void> {
  const [last] = await tx
    .select({ kind: ticketEvents.kind, note: ticketEvents.note })
    .from(ticketEvents)
    .where(eq(ticketEvents.ticketId, ticket.id))
    .orderBy(desc(ticketEvents.id))
    .limit(1);
  if (last?.kind === "outsider" && last.note === note) return;
  await assertNotFilling(tx, row, ["outsider"]);
  const outsider = { id: null, fullName: "هاتف آخر" };
  // أجبنا عنه أو سألنا صاحبه، وعاد من يقول غير ذلك
  if (ticket.status === "waiting" || ticket.status === "solved") await backToUs(tx, ticket);
  await addEvent(tx, ticket.id, "outsider", outsider, note);
  if (ticket.caseId !== null) {
    await addCaseEvent(tx, ticket.caseId, "note", outsider, `كُتب من هاتف آخر: ${note}`);
  }
}

/** لمن أبلغ حد، ولمن يكتب من هاتف آخر حد، فلا يُسكت الثاني الأول */
async function assertNotFilling(
  tx: Tx,
  row: ShipmentRow,
  kinds: ("answer" | "reopen" | "outsider")[],
): Promise<void> {
  const [written] = await tx
    .select({ count: count() })
    .from(ticketEvents)
    .innerJoin(tickets, eq(tickets.id, ticketEvents.ticketId))
    .where(
      and(
        ofCustomer(row),
        inArray(ticketEvents.kind, kinds),
        isNull(ticketEvents.actorId),
        gt(ticketEvents.at, LAST_DAY),
      ),
    );
  if ((written?.count ?? 0) < TRACK_NOTES_PER_DAY) return;
  throw new AppError(429, "many_reports", "وصلنا كل ما كتبته. نرد عليك قريباً، أو اتصل بنا");
}

async function isSent(tx: Tx, row: ShipmentRow, requestId: string): Promise<boolean> {
  const mine = and(ofCustomer(row), eq(tickets.requestId, requestId));
  return (await tx.$count(tickets, mine)) > 0;
}

async function sameOpen(
  tx: Tx,
  row: ShipmentRow,
  topic: TicketRow["topic"],
): Promise<TicketRow | undefined> {
  const [open] = await tx
    .select()
    .from(tickets)
    .where(and(ofCustomer(row), eq(tickets.topic, topic), ne(tickets.status, "closed")))
    .orderBy(desc(tickets.id))
    .limit(1)
    .for("update");
  return open;
}

async function assertNotFlooding(tx: Tx, row: ShipmentRow): Promise<void> {
  const today = and(ofCustomer(row), gt(tickets.openedAt, LAST_DAY));
  if ((await tx.$count(tickets, today)) < TRACK_REPORTS_PER_DAY) return;
  throw new AppError(
    429,
    "many_reports",
    "وصلتنا بلاغاتك. اكتب الجديد داخل بلاغ مفتوح، أو اتصل بنا",
  );
}
