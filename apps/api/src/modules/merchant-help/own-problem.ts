/** ما يبلّغ عنه التاجر: عمّ يسأل، وعلى من الشكوى، والقضية التي تُفتح مع المطالبة */
import {
  isLateClaim,
  isWithUs,
  type OwnProblemBody,
  ownProblemOf,
  PERSONAL_TOPICS,
  TICKET_TOPICS,
  TOP_LEVEL,
} from "@dahab/shared";
import { and, eq, isNull, ne } from "drizzle-orm";
import { elevated, onlyRow, type Tx } from "../../db/client.ts";
import { merchantDues, merchants, payouts, shipments, tickets } from "../../db/schema/index.ts";
import { signerOf } from "../../lib/actor.ts";
import { AppError, invalidField } from "../../lib/errors.ts";
import type { Member } from "../../lib/member.ts";
import { findPerson } from "../../lib/people.ts";
import { shipmentsOfMember } from "../../lib/scope.ts";
import { addEvent, handOver, lockCase } from "../cases/case-file.ts";
import { postFor } from "../cases/case-owner.ts";
import { openCasesOf, openShipmentCase } from "../cases/shipment-cases.ts";
import { SHIPMENT_LOCK, type ShipmentRow } from "../shipments/shipment-row.ts";
import { openTicket, saveTicket, type TicketRow } from "../tickets/ticket-file.ts";

export const isPersonal = (topic: TicketRow["topic"]): boolean =>
  (PERSONAL_TOPICS as readonly string[]).includes(topic);

/** ما بُلّغ عنه بعد فحصه: شحنته أو كشفه، ونصه */
export interface Report {
  shipment: ShipmentRow | null;
  payoutId: number | null;
  text: string;
}

export async function readReport(tx: Tx, member: Member, body: OwnProblemBody): Promise<Report> {
  const { about, label, needsText, photos } = ownProblemOf(body.problem);
  if (needsText && !body.text) throw invalidField("text", "اكتب ماذا حدث");
  if (photos && new Set(body.photoIds).size < photos.atLeast) {
    throw invalidField("photoIds", `نحتاج ${photos.label}`);
  }
  const text = body.text ? `${label}: ${body.text}` : label;
  if (about === "payout") {
    return { shipment: null, payoutId: await payoutOf(tx, member, body.payoutId), text };
  }
  if (body.number === null) {
    if (about !== "person") throw invalidField("number", "اختر الشحنة");
    return { shipment: null, payoutId: null, text };
  }
  const shipment =
    about === "line"
      ? await paidShipment(tx, member, body.number)
      : await visibleShipment(tx, member, body.number);
  if (!shipment) {
    throw invalidField(
      "number",
      about === "line" ? "لم يدخل حسابك مبلغ هذه الشحنة بعد" : "لا توجد شحنة بهذا الرقم",
    );
  }
  if (!isWithUs(shipment.status)) {
    throw new AppError(409, "not_with_us", "لم نستلم هذه الشحنة، فلا شيء عندنا عنها");
  }
  return { shipment, payoutId: null, text };
}

/** تُقفل كما في بقية الأقسام، ففتح القضية قد يحجز مستحقها */
async function visibleShipment(tx: Tx, member: Member, number: string) {
  const [seen] = await tx
    .select({ id: shipments.id })
    .from(shipments)
    .where(and(eq(shipments.number, number), shipmentsOfMember(member)));
  if (!seen) return undefined;
  const rows = await elevated(tx, () =>
    tx.select().from(shipments).where(eq(shipments.id, seen.id)).for(SHIPMENT_LOCK),
  );
  return onlyRow(rows);
}

/** المحاسب لا يرى الشحنات، ويرى سطرها في حسابه */
async function paidShipment(tx: Tx, { merchantId }: Member, number: string) {
  const rows = await elevated(tx, () =>
    tx
      .select({ row: shipments })
      .from(shipments)
      .innerJoin(merchantDues, eq(merchantDues.shipmentId, shipments.id))
      .where(and(eq(shipments.number, number), eq(merchantDues.merchantId, merchantId)))
      .limit(1),
  );
  return rows[0]?.row;
}

async function payoutOf(tx: Tx, { merchantId }: Member, id: number | null): Promise<number> {
  if (id === null) throw invalidField("payoutId", "اختر الكشف");
  const [found] = await tx
    .select({ id: payouts.id })
    .from(payouts)
    .where(and(eq(payouts.id, id), eq(payouts.merchantId, merchantId)));
  if (!found) throw invalidField("payoutId", "لا يوجد كشف بهذا الرقم");
  return found.id;
}

/** طلب مفتوح عن الشيء نفسه من فريقه. الشكوى كل واحدة وحدها */
export async function sameOpen(
  tx: Tx,
  { merchantId }: Member,
  topic: TicketRow["topic"],
  { shipment, payoutId }: Report,
): Promise<number | undefined> {
  if (isPersonal(topic)) return undefined;
  const [open] = await tx
    .select({ id: tickets.id })
    .from(tickets)
    .where(
      and(
        eq(tickets.merchantId, merchantId),
        eq(tickets.asker, "merchant"),
        eq(tickets.topic, topic),
        ne(tickets.status, "closed"),
        shipment ? eq(tickets.shipmentId, shipment.id) : isNull(tickets.shipmentId),
        payoutId === null ? undefined : eq(tickets.payoutId, payoutId),
      ),
    )
    .limit(1);
  return open?.id;
}

/** null إذا وصل الطلب نفسه قبلها */
export async function openFor(
  tx: Tx,
  member: Member,
  { requestId, problem, isCourier }: OwnProblemBody,
  { shipment, payoutId, text }: Report,
): Promise<TicketRow | null> {
  const { topic, priority } = ownProblemOf(problem);
  return elevated(tx, async () => {
    const merchant = onlyRow(
      await tx.select().from(merchants).where(eq(merchants.id, member.merchantId)),
    );
    const courierId = isCourier ? shipment?.courierId : null;
    const person = courierId ? await findPerson(tx, courierId, undefined) : undefined;
    const opened = await openTicket(tx, {
      ...{ requestId, topic, text, payoutId, person },
      asker: "merchant",
      channel: "app",
      chosen: priority ?? null,
      isUnnamed: topic === "complaint" && !person,
      subject: {
        shipmentId: shipment?.id ?? null,
        merchantId: merchant.id,
        branchId: merchant.branchId,
        // صاحب المتجر قد يكون اسمه اسم متجره
        askerName: [...new Set([member.fullName, merchant.name])].join("، "),
        phone: member.phone,
      },
      openedBy: signerOf(member),
    });
    if (opened && shipment && ownProblemOf(problem).claims) {
      await openClaim(tx, member, opened, shipment, problem, text);
    }
    return opened;
  });
}

/** المطالبة قضية من أول لحظة، لها صاحب ومهلة. وإذا كانت للشحنة قضية من نوعها تُربط بها */
async function openClaim(
  tx: Tx,
  member: Member,
  ticket: TicketRow,
  shipment: ShipmentRow,
  problem: OwnProblemBody["problem"],
  text: string,
): Promise<void> {
  const { claims } = ownProblemOf(problem);
  if (!claims) return;
  const kind = shipment.direction === "return" ? claims.comingBack : claims.onTheWay;
  const [known] = await openCasesOf(tx, shipment.id, [kind]);
  const isLate = isLateClaim(shipment.status, shipment.statusChangedAt, new Date());
  const said = isLate ? `${text}. وصلت المطالبة بعد مدتها، فتقررها الإدارة` : text;
  const caseId =
    known?.id ??
    (await openShipmentCase(tx, shipment, { kind, actor: signerOf(member), note: said }));
  if (known) await addEvent(tx, known.id, "note", signerOf(member), said);
  if (isLate && !known) await toHeadOffice(tx, caseId);
  await saveTicket(tx, ticket.id, { status: "in_case", caseId });
}

async function toHeadOffice(tx: Tx, caseId: number): Promise<void> {
  const row = await lockCase(tx, caseId);
  const { kind, branchId, heldById } = row;
  const post = await postFor(tx, { kind, branchId, level: TOP_LEVEL, except: [heldById] });
  await handOver(tx, row, post);
}

export const titleOf = (topic: TicketRow["topic"]): string => TICKET_TOPICS[topic].label;
