import {
  FINAL_STATUSES,
  isWithUs,
  mayReport,
  memberCan,
  type OwnProblemKind,
  ownProblemOf,
  type Status,
} from "@dahab/shared";
import { and, desc, eq, sql } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { merchantDues, shipments, tickets } from "../../db/schema/index.ts";
import { notFound } from "../../lib/errors.ts";
import type { Member } from "../../lib/member.ts";
import { shipmentsOfMember } from "../../lib/scope.ts";
import { isPersonal } from "./own-problem.ts";
import { ticketsOfMember, toOwnRow } from "./own-ticket-view.ts";

/** لا نحتاج لجلب الملف والصور والأحاديث كاملة كي نعرض ما ينتظر التاجر على هذا الوصل. */
export async function shipmentHelp(tx: Tx, member: Member, number: string) {
  if (!memberCan(member, "shipments.read")) throw notFound("الشحنة");
  const [shipment] = await tx
    .select({
      id: shipments.id,
      status: shipments.status,
      direction: shipments.direction,
      recipientName: shipments.recipientName,
    })
    .from(shipments)
    .where(and(eq(shipments.number, number), shipmentsOfMember(member)));
  if (!shipment) throw notFound("الشحنة");
  const paid =
    mayReport(member, "wrong_line") &&
    isWithUs(shipment.status) &&
    (await elevated(tx, async () =>
      tx.$count(
        merchantDues,
        and(
          eq(merchantDues.shipmentId, shipment.id),
          eq(merchantDues.merchantId, member.merchantId),
        ),
      ),
    )) > 0;
  const problems = shipmentProblems(shipment.status, shipment.direction === "return", paid).filter(
    (kind) => mayReport(member, kind) && (kind !== "other" || memberCan(member, "tickets.open")),
  );
  const rows = await tx
    .select()
    .from(tickets)
    .where(and(eq(tickets.shipmentId, shipment.id), ticketsOfMember(member)))
    .orderBy(
      sql`case ${tickets.status} when 'waiting' then 0 when 'solved' then 1 when 'closed' then 3 else 2 end`,
      desc(tickets.id),
    )
    .limit(20);
  // الموضوع نفسه الذي يستخدمه sameOpen عند الحفظ. لا نربط شكوى شخصية بشكوى سابقة.
  const existing = problems.flatMap((problem) => {
    const { topic } = ownProblemOf(problem);
    if (isPersonal(topic)) return [];
    const prior = rows.find(
      (row) => row.topic === topic && row.status !== "closed" && row.payoutId === null,
    );
    return prior ? [{ problem, id: prior.id }] : [];
  });
  return {
    existing,
    problems,
    tickets: rows.map((row) => toOwnRow({ row, number, recipientName: shipment.recipientName })),
  };
}

/** لا نغيّر حق المطالبة بصور طرد وصل تالفاً حتى إذا انتهى التوصيل. */
export function shipmentProblems(
  status: Status,
  returning: boolean,
  paid: boolean,
): OwnProblemKind[] {
  if (!isWithUs(status)) return ["other"];
  const available: OwnProblemKind[] = [];
  if (!FINAL_STATUSES.includes(status)) available.push("late");
  if (paid) available.push("wrong_line");
  if (status === "lost") return [...available, "other", "person"];
  if (status === "out_for_delivery" && !returning) available.push("person");
  if (status === "partially_delivered") available.push("missing_piece", "wrong_goods", "damaged");
  else if (returning || status === "returned")
    available.push("wrong_goods", "damaged", "missing_piece");
  else available.push("damaged", "missing_piece", "wrong_goods");
  if (!available.includes("person")) available.push("person");
  return [...available, "other"];
}
