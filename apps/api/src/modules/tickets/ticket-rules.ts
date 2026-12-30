/** ما يحق لكل مستخدم في التذكرة الآن */
import {
  can,
  isAbove,
  TICKET_PRIORITY_CODES,
  TICKET_REOPEN_DAYS,
  type TicketStep,
  topicOf,
} from "@dahab/shared";
import { and, eq, ne, or, type SQL, sql } from "drizzle-orm";
import { branches, tickets, users } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { colleaguesInScope, worksInBranch } from "../../lib/covers.ts";
import { holdersOf } from "../../lib/roles.ts";
import { inBranches } from "../../lib/scope.ts";
import type { TicketRow } from "./ticket-file.ts";

/** فرعها، ومن سجل مكالمتها ولو كانت لفرع آخر. ومن عليه الشكوى لا يراها */
export const ticketsInScope = (actor: Actor): SQL | undefined =>
  and(
    actor.scope === "company"
      ? undefined
      : or(
          and(inBranches(actor, tickets.branchId), eq(tickets.isPrivate, false)),
          eq(tickets.openedBy, actor.id),
        ),
    sql`${tickets.aboutId} is distinct from ${actor.id}`,
  );

/** ما فيه خسارة أو مال أو شخص لا يُجاب عنه قبل قضيته */
export const needsCase = ({ topic, caseId }: TicketRow): boolean =>
  topicOf(topic).caseOnly === true && caseId === null;

export function stepsFor(actor: Actor, row: TicketRow): TicketStep[] {
  if (!can(actor, "tickets.work")) return [];
  const isMine = row.ownerId === actor.id;
  const manages = can(actor, "cases.decide");
  const allowed = STEPS_IN[row.status](row, { isMine, manages });
  return allowed.filter(([, may]) => may).map(([step]) => step);
}

interface Hands {
  isMine: boolean;
  manages: boolean;
}
type Allowed = [TicketStep, boolean][];

const top = TICKET_PRIORITY_CODES.at(-1) ?? "emergency";
const STEPS_IN: Record<TicketRow["status"], (row: TicketRow, hands: Hands) => Allowed> = {
  open: (row, { isMine, manages }) => {
    const works = isMine || manages;
    return [
      ["solve", works && !needsCase(row)],
      ["to_case", works && row.caseId === null],
      ["reply", works],
      ["ask", works],
      ["to_follow_up", works && row.shipmentId !== null && !needsCase(row)],
      ["retopic", works],
      ["raise", works && isAbove(top, row.priority)],
      ["assign", works],
      ["take", !isMine],
      ["note", true],
    ];
  },
  waiting: (_, { isMine, manages }) => [
    ["answer", true],
    ["assign", isMine || manages],
    ["take", !isMine],
    ["note", true],
  ],
  in_case: () => [
    ["reply", true],
    ["note", true],
  ],
  solved: () => [
    ["confirm", true],
    ["answer", true],
    ["note", true],
  ],
  closed: (row, { isMine, manages }) => [
    ["reopen", isRecent(row)],
    // من عمل عليها لا يراجع تقييمه
    ["review", manages && !isMine && row.rating === "bad" && row.reviewedAt === null],
  ],
};

const isRecent = ({ closedAt }: TicketRow): boolean =>
  closedAt !== null && Date.now() - closedAt.getTime() < TICKET_REOPEN_DAYS * 86_400_000;

/** الشرط نفسه للاختيار والحفظ. لاستلامها بنفسه خطوة مستقلة. */
export const canOwn = (actor: Actor, { branchId, aboutId, isPrivate, ownerId }: TicketRow) =>
  and(
    colleaguesInScope(actor),
    users.isActive,
    ne(users.id, actor.id),
    ownerId === null ? undefined : ne(users.id, ownerId),
    aboutId === null ? undefined : ne(users.id, aboutId),
    or(
      and(eq(users.scope, "company"), holdersOf("tickets.work")),
      branchId === null || isPrivate
        ? undefined
        : or(
            worksInBranch(branchId, "tickets.work"),
            and(
              holdersOf("tickets.work"),
              eq(
                users.regionId,
                sql`(select ${branches.regionId} from ${branches} where ${branches.id} = ${branchId})`,
              ),
            ),
          ),
    ),
  );
