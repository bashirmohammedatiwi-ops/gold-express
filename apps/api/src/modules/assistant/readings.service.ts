/** ما اقترحه المساعد في تذكرة، وحكم الموظف عليه */
import type { AssistantChange, ReadingVerdictBody, TicketReading } from "@dahab/shared";
import { and, eq } from "drizzle-orm";
import { type Db, elevated, type Tx } from "../../db/client.ts";
import { assistantChanges, ticketReadings, tickets } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { AppError, notFound } from "../../lib/errors.ts";
import type { Member } from "../../lib/member.ts";
import { ticketsOfMember } from "../merchant-help/own-ticket-view.ts";
import { stepsFor, ticketsInScope } from "../tickets/ticket-rules.ts";
import { lockForStep, type TicketStepsService } from "../tickets/ticket-steps.service.ts";
import { changesWhere } from "./assistant-changes.ts";

export class ReadingsService {
  readonly #db: Db;
  readonly #steps: Pick<TicketStepsService, "stepLocked">;

  constructor(db: Db, steps: Pick<TicketStepsService, "stepLocked">) {
    this.#db = db;
    this.#steps = steps;
  }

  /** null إذا لم يقرأها، أو ما زال يقرؤها */
  get(actor: Actor, ticketId: number): Promise<TicketReading | null> {
    return this.#db.asActor(actor, (tx) => readingOf(tx, actor, ticketId));
  }

  /** بطاقة طلبه، لمن يرى الطلب من فريق التاجر */
  cardFor(member: Member, ticketId: number): Promise<AssistantChange | null> {
    return this.#db.asMember(member, async (tx) => {
      const [seen] = await tx
        .select({ id: tickets.id })
        .from(tickets)
        .where(and(eq(tickets.id, ticketId), ticketsOfMember(member)));
      if (!seen) throw notFound("الطلب");
      const [card] = await changesWhere(tx, eq(assistantChanges.ticketId, ticketId));
      return card?.change ?? null;
    });
  }

  /** الإرسال هو خطوة «أجب عنها» نفسها، بصلاحيتها ومهلها، باسم الموظف */
  async judge(
    actor: Actor,
    ticketId: number,
    body: ReadingVerdictBody,
    meta: RequestMeta,
  ): Promise<void> {
    await this.#db.asActor(actor, async (tx) => {
      const ticket = await lockForStep(tx, actor, ticketId, body);
      const reading = await readingOf(tx, actor, ticketId);
      if (!reading?.mayJudge)
        throw new AppError(409, "nothing_to_judge", "لا اقتراح ينتظر رأيك هنا");
      if (body.verdict === "send") {
        await this.#steps.stepLocked(tx, actor, ticket, { step: "solve", note: body.text }, meta);
      }
      const isSame = body.verdict === "send" && body.text === reading.reply;
      await tx
        .update(ticketReadings)
        .set({
          ...(body.verdict === "send"
            ? { verdict: isSame ? "sent" : "edited", sent: body.text }
            : { verdict: "rejected", verdictNote: body.note }),
          judgedBy: actor.id,
          judgedAt: new Date(),
        })
        .where(eq(ticketReadings.ticketId, ticketId));
    });
  }
}

async function readingOf(tx: Tx, actor: Actor, ticketId: number): Promise<TicketReading | null> {
  const [ticket] = await tx
    .select()
    .from(tickets)
    .where(and(eq(tickets.id, ticketId), ticketsInScope(actor)));
  if (!ticket) throw notFound("التذكرة");
  const [reading] = await elevated(tx, () =>
    tx.select().from(ticketReadings).where(eq(ticketReadings.ticketId, ticketId)),
  );
  if (!reading?.summary || !reading.topic || !reading.priority) return null;
  const { summary, nextStep, topic, priority, reply, verdict } = reading;
  const [prepared] = await changesWhere(tx, eq(assistantChanges.ticketId, ticketId));
  return {
    ...{ summary, nextStep, topic, priority, reply, verdict },
    change: prepared?.change ?? null,
    mayJudge: reply !== null && verdict === null && stepsFor(actor, ticket).includes("solve"),
  };
}
