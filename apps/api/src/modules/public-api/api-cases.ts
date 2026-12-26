/** قضايا الشحنات كما يقرؤها نظام التاجر. وهي طلباته في تطبيقه نفسها، بلا مال ولا شكوى على شخص */
import {
  API_COMPENSATION_STATUSES,
  type ApiCase,
  type ApiCasePage,
  type ApiCases,
  type apiCaseQuery,
  MONEY_TOPICS,
  OWN_COMPENSATION_STATES,
  OWN_TICKET_LABELS,
  OWN_TICKET_LINES,
  type OwnCompensation,
  type OwnTicketLine,
  PERSONAL_TOPICS,
} from "@dahab/shared";
import { and, eq, exists, isNotNull, lt, notInArray, type SQL } from "drizzle-orm";
import type { z } from "zod";
import type { Db, Tx } from "../../db/client.ts";
import { compensations, shipments, tickets } from "../../db/schema/index.ts";
import type { Member } from "../../lib/member.ts";
import { PAGE, pageOf } from "../../lib/page.ts";
import { readOwnCompensations } from "../merchant-help/own-compensations.reader.ts";
import { type Found, linesOf, ticketsWhere, toOwnRow } from "../merchant-help/own-ticket-view.ts";
import { ApiProblem } from "./api-problem.ts";
import { referencesOf } from "./references.ts";

/** ما يصل به الحدث case.updated هو ما يُقرأ هنا */
const IS_CASE = and(
  isNotNull(tickets.shipmentId),
  notInArray(tickets.topic, [...MONEY_TOPICS, ...PERSONAL_TOPICS]),
);

async function read(
  tx: Tx,
  member: Member,
  where: SQL | undefined,
  limit: number,
): Promise<{ found: Found; view: ApiCase }[]> {
  const rows = await ticketsWhere(tx, member, and(IS_CASE, where), limit);
  const references = await referencesOf(
    tx,
    rows.map(({ number }) => number ?? ""),
  );
  return rows.map((found) => {
    const { id, title, status, number, openedAt } = toOwnRow(found);
    return {
      found,
      view: {
        ...{ id, title, status, number: number ?? "" },
        reference: references.get(number ?? "") ?? null,
        status_text: OWN_TICKET_LABELS[status],
        opened_at: openedAt,
        reply_by: status === "open" ? found.row.dueAt.toISOString() : null,
      },
    };
  });
}

export const listCases = (
  db: Db,
  member: Member,
  { number, cursor }: z.output<typeof apiCaseQuery>,
): Promise<ApiCases> =>
  db.asMember(member, async (tx) => {
    const about = tx
      .select({ id: shipments.id })
      .from(shipments)
      .where(and(eq(shipments.id, tickets.shipmentId), eq(shipments.number, number ?? "")));
    const where = and(
      cursor === undefined ? undefined : lt(tickets.id, cursor),
      number === undefined ? undefined : exists(about),
    );
    const { items, nextCursor } = pageOf(
      await read(tx, member, where, PAGE + 1),
      ({ view }) => view.id,
    );
    return { items: items.map(({ view }) => view), next: nextCursor };
  });

export const findCase = (db: Db, member: Member, id: number): Promise<ApiCasePage> =>
  db.asMember(member, async (tx) => {
    const [one] = await read(tx, member, eq(tickets.id, id), 1);
    if (!one) throw new ApiProblem(404, "not_found");
    const { shipmentId } = one.found.row;
    const ofShipment = shipmentId === null ? undefined : eq(compensations.shipmentId, shipmentId);
    return {
      ...one.view,
      messages: (await linesOf(tx, id)).map(toMessage),
      compensations: ofShipment
        ? (await readOwnCompensations(tx, member, ofShipment, PAGE)).map(toApiCompensation)
        : [],
    };
  });

const toMessage = ({ at, kind, byName, note }: OwnTicketLine) => ({
  at,
  from: byName === null ? ("us" as const) : ("merchant" as const),
  text: note ?? OWN_TICKET_LINES[kind],
});
const toApiCompensation = (one: OwnCompensation) => ({
  id: one.id,
  status: API_COMPENSATION_STATUSES[one.state],
  status_text: OWN_COMPENSATION_STATES[one.state],
  amount: one.amount,
  paid_amount: one.paidAmount,
  reason: one.why,
  decided_at: one.decidedAt,
  answer_by: one.answerBy,
});
