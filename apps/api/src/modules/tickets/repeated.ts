/** السبب نفسه في فرع عدة مرات في أسبوع: قضية واحدة تُصلح السبب، وتُعد فيها تذاكره */
import { TICKET_REPEAT_DAYS, topicOf } from "@dahab/shared";
import { and, eq, gt, inArray, isNull, sql } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { cases, tickets } from "../../db/schema/index.ts";
import { workplaceOf } from "../../lib/workplace.ts";
import { openCase } from "../cases/case-file.ts";
import type { TicketRow } from "./ticket-file.ts";

export async function noticeRepeated(tx: Tx, { branchId, topic }: TicketRow): Promise<void> {
  if (branchId === null || topic === "other") return;
  // تذكرتان في اللحظة نفسها لا تفتحان قضيتين
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${`repeated_${branchId}_${topic}`}, 0))`,
  );
  const same = and(eq(tickets.branchId, branchId), eq(tickets.topic, topic));
  await elevated(tx, async () => {
    const alike = await tx
      .select({ id: tickets.id })
      .from(tickets)
      .where(
        and(
          same,
          isNull(tickets.causeCaseId),
          gt(tickets.openedAt, sql`now() - make_interval(days => ${TICKET_REPEAT_DAYS})`),
        ),
      );
    const [open] = await tx
      .select({ id: cases.id })
      .from(cases)
      .innerJoin(tickets, eq(tickets.causeCaseId, cases.id))
      .where(and(same, isNull(cases.closedAt)))
      .limit(1);
    const { rules } = await workplaceOf(tx, branchId);
    if (!open && alike.length < rules.repeatedTickets) return;
    const caseId =
      open?.id ??
      (await openCase(tx, {
        kind: "repeated_tickets",
        branchId,
        value: 0,
        note: `«${topicOf(topic).label}» ${alike.length} مرات في ${TICKET_REPEAT_DAYS} أيام`,
        actor: null,
      }));
    await tx
      .update(tickets)
      .set({ causeCaseId: caseId })
      .where(
        inArray(
          tickets.id,
          alike.map(({ id }) => id),
        ),
      );
  });
}
