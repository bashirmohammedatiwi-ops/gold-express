/** ما تفعله كل خطوة في التذكرة بعد أن سُمح بها */
import {
  isAbove,
  problemOf,
  type TicketPriority,
  type TicketStep,
  type TicketStepBody,
  topicOf,
} from "@dahab/shared";
import { and, eq } from "drizzle-orm";
import { elevated, onlyRow, type Tx } from "../../db/client.ts";
import { shipments, users } from "../../db/schema/index.ts";
import type { Actor, Signer } from "../../lib/actor.ts";
import { AppError, invalidField } from "../../lib/errors.ts";
import { findPerson } from "../../lib/people.ts";
import { openReported } from "../cases/case-steps.service.ts";
import { openCasesOf } from "../cases/shipment-cases.ts";
import { isFollowable } from "../follow-ups/calls.service.ts";
import { needFollowUp } from "../follow-ups/follow-up-file.ts";
import { sharePhotosWithCase } from "../photos/photo-links.ts";
import { lockShipment } from "../shipments/shipment-row.ts";
import {
  addEvent,
  backToUs,
  dueOf,
  hiddenFrom,
  postAt,
  saveTicket,
  startLevel,
  type TicketRow,
  type Who,
} from "./ticket-file.ts";
import { canOwn } from "./ticket-rules.ts";

type Step<S extends TicketStep> = Extract<TicketStepBody, { step: S }>;

export const theirTurn = (status: "solved" | "waiting") => ({ status, quietSince: new Date() });
export const answered = ({ repliedAt }: TicketRow) => ({ repliedAt: repliedAt ?? new Date() });

/** أول رد ينقل العداد إلى مهلة الحل. ما بعده لا يمددها */
export async function reply(tx: Tx, actor: Actor, row: TicketRow, note: string): Promise<void> {
  if (row.repliedAt === null) {
    const repliedAt = new Date();
    const dueAt = await elevated(tx, () => dueOf(tx, { ...row, repliedAt }));
    await saveTicket(tx, row.id, { repliedAt, dueAt });
  }
  await addEvent(tx, row.id, "reply", actor, note);
}

export async function toFollowUp(
  tx: Tx,
  actor: Actor,
  row: TicketRow,
  note: string,
): Promise<void> {
  const shipment = await lockShipment(tx, actor, await numberOf(tx, row));
  if (!isFollowable(shipment)) {
    throw new AppError(409, "nothing_to_follow", "انتهت متابعة هذه الشحنة");
  }
  const isWaiting = row.topic === "courier_waiting" && shipment.status === "out_for_delivery";
  await needFollowUp(tx, shipment, isWaiting ? "courier_waiting" : "asked", note);
  await saveTicket(tx, row.id, { ...answered(row), ...theirTurn("solved") });
  await addEvent(tx, row.id, "to_follow_up", actor, note);
}

const numberOf = async (tx: Tx, { shipmentId }: TicketRow): Promise<string> =>
  onlyRow(
    await tx
      .select({ number: shipments.number })
      .from(shipments)
      .where(eq(shipments.id, shipmentId ?? 0)),
  ).number;

export async function toCase(
  tx: Tx,
  actor: Actor,
  row: TicketRow,
  body: Step<"to_case">,
): Promise<void> {
  const { kind, courierId, note } = body;
  const personal = problemOf(kind).about === "courier";
  if (personal && !courierId) throw invalidField("courierId", "اختر من تخصه القضية");
  if (!personal && courierId) throw invalidField("courierId", "نوع القضية لا يخص موظفاً");
  const [known] = !personal && row.shipmentId ? await openCasesOf(tx, row.shipmentId, [kind]) : [];
  const number = row.shipmentId ? await numberOf(tx, row) : null;
  const caseId =
    known?.id ??
    (await openReported(tx, actor, {
      kind,
      // القضية على شخص بعينه تتبعه، وليس من بيده الشحنة الآن
      number: courierId ? null : number,
      courierId,
      merchantId: row.merchantId,
      branchId: row.branchId,
      value: 0,
      note: courierId && number ? `${note}. الشحنة ${number}` : note,
    }));
  await saveTicket(tx, row.id, {
    ...answered(row),
    ...(courierId && (await nowAbout(tx, row, courierId))),
    status: "in_case",
    caseId,
  });
  await elevated(tx, () => sharePhotosWithCase(tx, row.id, caseId));
  await addEvent(tx, row.id, "to_case", actor, note);
}

/** عُرف من عليه الشكوى الآن، فتُخفى عنه، وتنتقل إذا كان مديراً */
async function nowAbout(tx: Tx, row: TicketRow, personId: string) {
  return elevated(tx, async () => {
    const hidden = hiddenFrom(await findPerson(tx, personId, undefined));
    const moves = hidden.isPrivate && !row.isPrivate;
    return { ...hidden, ...(moves && (await postAt(tx, { ...row, ...hidden }))) };
  });
}

export async function assign(
  tx: Tx,
  actor: Actor,
  row: TicketRow,
  { ownerId, note }: Step<"assign">,
) {
  const [owner] = await tx
    .select({ id: users.id, fullName: users.fullName })
    .from(users)
    .where(and(eq(users.id, ownerId), canOwn(actor, row)));
  if (!owner) throw invalidField("ownerId", "اختر زميلاً آخر يعمل على التذاكر في هذا الفرع");
  await saveTicket(tx, row.id, { ownerId: owner.id, ownerName: owner.fullName });
  await addEvent(tx, row.id, "assign", actor, `${owner.fullName}: ${note}`);
}

/** الموضوع الصحيح قد يرفع الأولوية، ولا يخفضها */
export async function retopic(tx: Tx, who: Who, row: TicketRow, topic: TicketRow["topic"]) {
  const { label, priority, needsShipment } = topicOf(topic);
  if (needsShipment && row.shipmentId === null) {
    throw invalidField("topic", "هذا الموضوع يحتاج رقم شحنة. سجل تذكرة جديدة برقمها");
  }
  await saveTicket(tx, row.id, {
    topic,
    ...(isAbove(priority, row.priority) && (await raised(tx, row, priority))),
  });
  await addEvent(tx, row.id, "retopic", who, label);
}

export async function raise(tx: Tx, who: Who, row: TicketRow, { priority, note }: Step<"raise">) {
  if (!isAbove(priority, row.priority)) {
    throw invalidField("priority", "اختر أولوية أعلى من أولويتها الآن");
  }
  await saveTicket(tx, row.id, await raised(tx, row, priority));
  await addEvent(tx, row.id, "raise", who, note);
}

/** مهلتها أقصر، ولا تبتعد إذا كانت أقرب. والطارئ ينتقل إلى مدير */
async function raised(tx: Tx, row: TicketRow, priority: TicketPriority) {
  return elevated(tx, async () => {
    const level = startLevel({ ...row, priority });
    const post = level > row.level ? await postAt(tx, { ...row, level }) : { level: row.level };
    const dueAt = await dueOf(tx, { ...row, priority, level: post.level });
    return { ...post, priority, dueAt: new Date(Math.min(+dueAt, +row.dueAt)) };
  });
}

export async function confirm(
  tx: Tx,
  actor: Signer,
  row: TicketRow,
  { rating, note }: Pick<Step<"confirm">, "rating" | "note">,
): Promise<void> {
  await saveTicket(tx, row.id, {
    status: "closed",
    quietSince: null,
    closedAt: new Date(),
    outcome: "confirmed",
    rating,
  });
  await addEvent(tx, row.id, "confirm", actor, note);
}

export async function reopen(tx: Tx, actor: Signer, row: TicketRow, note: string): Promise<void> {
  await backToUs(tx, row, { outcome: null, rating: null, closedAt: null, reviewedAt: null });
  await addEvent(tx, row.id, "reopen", actor, note);
}
