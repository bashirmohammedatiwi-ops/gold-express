/** ما يفعله صاحب التذكرة بنفسه: التاجر من تطبيقه، والزبون من صفحة شحنته */
import {
  type CaseKind,
  isLateClaim,
  type OwnTicketStep,
  type OwnTicketStepBody,
  TICKET_REOPEN_DAYS,
  TOP_LEVEL,
} from "@dahab/shared";
import { and, desc, eq, gt } from "drizzle-orm";
import type { Tx } from "../../db/client.ts";
import { ticketEvents } from "../../db/schema/index.ts";
import type { Signer } from "../../lib/actor.ts";
import { addEvent as addCaseEvent, handOver, lockCase } from "../cases/case-file.ts";
import { postFor } from "../cases/case-owner.ts";
import { openCasesOf, openShipmentCase } from "../cases/shipment-cases.ts";
import type { ShipmentRow } from "../shipments/shipment-row.ts";
import { addEvent, backToUs, saveTicket, type TicketRow } from "./ticket-file.ts";
import { confirm, reopen } from "./ticket-moves.ts";

/** المطالبة قضية من أول لحظة، لها صاحب ومهلة. وإذا كانت للشحنة قضية من نوعها تُربط بها */
export async function openClaim(
  tx: Tx,
  ticket: TicketRow,
  shipment: ShipmentRow,
  { kind, signer, text }: { kind: CaseKind; signer: Signer; text: string },
): Promise<void> {
  const [known] = await openCasesOf(tx, shipment.id, [kind]);
  const isLate = isLateClaim(shipment.status, shipment.statusChangedAt, new Date());
  const said = isLate ? `${text}. وصلت المطالبة بعد مدتها، فتقررها الإدارة` : text;
  const caseId =
    known?.id ?? (await openShipmentCase(tx, shipment, { kind, actor: signer, note: said }));
  if (known) await addCaseEvent(tx, known.id, "note", signer, said);
  if (isLate && !known) await toHeadOffice(tx, caseId);
  await saveTicket(tx, ticket.id, { status: "in_case", caseId });
}

async function toHeadOffice(tx: Tx, caseId: number): Promise<void> {
  const row = await lockCase(tx, caseId);
  const { kind, branchId, heldById } = row;
  const post = await postFor(tx, { kind, branchId, level: TOP_LEVEL, except: [heldById] });
  await handOver(tx, row, post);
}

const isRecent = ({ closedAt }: TicketRow): boolean =>
  closedAt !== null && Date.now() - closedAt.getTime() < TICKET_REOPEN_DAYS * 86_400_000;

export function ownStepsFor(row: TicketRow): OwnTicketStep[] {
  if (row.status === "closed") return isRecent(row) ? ["reopen"] : [];
  return row.status === "solved" ? ["confirm", "answer"] : ["answer"];
}

/** الصور يلحقها من يناديها */
type OwnerStep =
  | Exclude<OwnTicketStepBody, { step: "answer" }>
  | Omit<Extract<OwnTicketStepBody, { step: "answer" }>, "photoIds">;

export async function takeOwnerStep(
  tx: Tx,
  signer: Signer,
  row: TicketRow,
  body: OwnerStep,
): Promise<void> {
  switch (body.step) {
    case "confirm":
      return confirm(tx, signer, row, body);
    case "reopen":
      return reopen(tx, signer, row, body.note);
    case "answer":
      if (row.status === "waiting" || row.status === "solved") await backToUs(tx, row);
      await addEvent(tx, row.id, "answer", signer, body.note);
      // يقرؤه من يعمل على القضية، فهو لا يفتح التذكرة
      if (row.status === "in_case" && row.caseId !== null) {
        await addCaseEvent(tx, row.caseId, "note", signer, body.note);
      }
  }
}

/**
 * أُعيد ما وصل. من يقول آخر سطر رآه نبحث بعده كله، فقد نكون كتبنا له قبل أن يعيد. وصفحة الزبون والنسخ
 * القديمة لا تقوله، فننظر في آخر سطر وحده
 */
export async function saidBefore(
  tx: Tx,
  { memberId, fullName }: Signer,
  ticketId: number,
  body: OwnerStep,
): Promise<boolean> {
  const isOfTicket = eq(ticketEvents.ticketId, ticketId);
  const { sawLine } = body;
  const later = tx
    .select()
    .from(ticketEvents)
    .where(sawLine === undefined ? isOfTicket : and(isOfTicket, gt(ticketEvents.id, sawLine)))
    .orderBy(desc(ticketEvents.id));
  return (await (sawLine === undefined ? later.limit(1) : later)).some(
    (one) =>
      one.actorId === null &&
      (one.memberId ?? undefined) === memberId &&
      one.actorName === fullName &&
      one.kind === body.step &&
      one.note === body.note,
  );
}
