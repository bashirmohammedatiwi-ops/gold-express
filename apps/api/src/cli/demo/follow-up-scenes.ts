/** قائمة متابعة فيها من كل نوع: مندوب واقف، وزبون لا يرد، وتاجر يقرر، ومواعيد ثُبّتت اليوم */
import { addDays, type CallBody, followUpAfter, INITIAL_WORK_RULES, isoDayOf } from "@dahab/shared";
import { and, asc, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import type { Db } from "../../db/client.ts";
import { followUps, shipments } from "../../db/schema/index.ts";
import { Events } from "../../lib/events.ts";
import { CallsService } from "../../modules/follow-ups/calls.service.ts";
import { followShipments, needFollowUp } from "../../modules/follow-ups/follow-up-file.ts";
import { OperationsService } from "../../modules/shipments/operations.service.ts";
import { actorFrom } from "./actors.ts";
import type { DemoCompany, DemoUser } from "./company.ts";

export async function addFollowUpScenes(db: Db, { people, najaf }: DemoCompany): Promise<void> {
  await failVisits(db, najaf.id, people.najafCourier);
  const waiting = await openForFailed(db, najaf.id);
  const events = new Events();
  events.onShipment(followShipments);
  const calls = new CallsService(db, new OperationsService(db, events));
  const support = actorFrom(people.najafSupport);
  const said: Partial<CallBody>[] = [
    { result: "date_set", postponedTo: addDays(isoDayOf(new Date()), 1) },
    { result: "address_given", note: "خلف مدرسة الفرات، الباب الأخضر" },
    { result: "our_fault", note: "المبلغ المكتوب غير الذي اتفق عليه مع المتجر" },
    { result: "no_answer" },
  ];
  for (const call of said) {
    const number = waiting.shift();
    if (!number) throw new Error("no failed shipment for a demo follow-up");
    await calls.record(support, number, {
      requestId: crypto.randomUUID(),
      party: "customer",
      result: "no_answer",
      postponedTo: null,
      phone: null,
      note: null,
      ...call,
    });
  }
  const urgent = waiting.pop();
  if (urgent) {
    await calls.request(actorFrom(people.najafSupervisor), urgent, "الزبون يريد تأجيلها إلى الغد");
  }
}

/** زيارات أمس في النجف: عادت إلى المخزن، ويتصل بها الموظف اليوم */
const FAILED_YESTERDAY = [
  ["no_answer", 2],
  ["refused", 1],
  ["wrong_number", 1],
  ["no_answer", 3],
  ["address_problem", 1],
  ["phone_off", 1],
  ["not_available", 2],
  ["refused", 2],
] as const;
const failVisits = (db: Db, branchId: number, courier: DemoUser) =>
  db.asSystem(async (tx) => {
    const stored = await tx
      .select({ id: shipments.id })
      .from(shipments)
      .where(
        and(
          eq(shipments.status, "at_warehouse"),
          eq(shipments.direction, "forward"),
          eq(shipments.currentBranchId, branchId),
          eq(shipments.destinationBranchId, branchId),
          isNull(shipments.failureReason),
        ),
      )
      .orderBy(asc(shipments.id))
      .limit(FAILED_YESTERDAY.length);
    for (const [index, { id }] of stored.entries()) {
      const [failureReason, attempts] = FAILED_YESTERDAY[index] ?? ["no_answer", 1];
      const visit = {
        attempts,
        failureReason,
        attemptFailedAt: new Date(Date.now() - (20 + index) * 3_600_000),
        courierId: courier.id,
        courierName: courier.fullName,
      };
      await tx.update(shipments).set(visit).where(eq(shipments.id, id));
    }
  });

/** البيانات التجريبية تُكتب في القاعدة مباشرة، فلم تفتح زياراتها الفاشلة مهامها */
async function openForFailed(db: Db, branchId: number): Promise<string[]> {
  return db.asSystem(async (tx) => {
    const failed = await tx
      .select()
      .from(shipments)
      .where(
        and(
          inArray(shipments.status, ["at_warehouse", "out_for_delivery"]),
          eq(shipments.direction, "forward"),
          isNotNull(shipments.attemptFailedAt),
          isNull(shipments.returnDecidedAt),
        ),
      )
      // ما في المخزن أولاً، ويبقى آخرها مع مندوبه ليطلب اتصالاً
      .orderBy(asc(shipments.status), asc(shipments.id));
    const here: string[] = [];
    for (const row of failed) {
      const kind = followUpAfter(row, INITIAL_WORK_RULES);
      if (!kind || !row.attemptFailedAt) continue;
      await needFollowUp(tx, row, kind);
      await tx
        .update(followUps)
        .set({ nextAt: row.attemptFailedAt })
        .where(eq(followUps.shipmentId, row.id));
      if (row.currentBranchId === branchId) here.push(row.number);
    }
    return here;
  });
}
