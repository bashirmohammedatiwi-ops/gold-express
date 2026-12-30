/** قضايا في كل حال: متأخرة، وتنتظر غيرنا، وتعويض ينتظر الموافقة، وآخر ينتظر جواب التاجر */
import { randomUUID } from "node:crypto";
import type { CaseKind } from "@dahab/shared";
import { and, desc, eq, gt, isNotNull, notExists } from "drizzle-orm";
import type { Db } from "../../db/client.ts";
import { cases, merchantDues, shipments } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { CaseStepsService } from "../../modules/cases/case-steps.service.ts";
import { CompensationsService } from "../../modules/compensations/compensations.service.ts";
import { followMoney } from "../../modules/money/shipment-money.ts";
import { OperationsService } from "../../modules/shipments/operations.service.ts";
import { actorFrom, META } from "./actors.ts";
import type { DemoCompany } from "./company.ts";
import { demoEvents } from "./demo-events.ts";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

export async function addProblemScenes(db: Db, { people, najaf }: DemoCompany): Promise<void> {
  const support = actorFrom(people.najafSupport);
  const supervisor = actorFrom(people.najafSupervisor);
  const manager = actorFrom(people.najafManager);
  const steps = new CaseStepsService(db);
  const compensations = new CompensationsService(db, new OperationsService(db, demoEvents()));
  await cancelCounted(db, najaf.id, manager);
  const delivered = await deliveredIn(db, najaf.id, 6);
  let next = 0;
  /** بلاغ عن آخر شحنة سُلّمت وبلا قضية */
  const report = (actor: Actor, kind: CaseKind, note: string) => {
    const number = delivered[next++];
    if (!number) throw new Error("no delivered shipment for a demo case");
    const rest = { courierId: null, merchantId: null, branchId: null, value: 0 };
    return steps.report(actor, { kind, number, note, ...rest }, META);
  };

  const overcharged = await report(
    support,
    "overcharged",
    "الزبون يقول إنه دفع 10,000 زيادة. المندوب لم يُسأل بعد.",
  );
  await setDue(db, overcharged, 25 * MINUTE);

  // عند الإدارة تقف المتأخرة، فلا أحد فوقها تنتقل إليه
  const about = { number: null, courierId: null, merchantId: null, branchId: najaf.id, value: 0 };
  const closed = await steps.report(
    support,
    { ...about, kind: "road_closed", note: "طريق الكوفة مغلق منذ الفجر، و12 شحنة تنتظر." },
    META,
  );
  await setDue(db, closed, -3 * HOUR);

  const denied = await report(
    support,
    "denied_delivery",
    "الزبون يقول إن شيئاً لم يصله، والرمز لم يُطلب منه.",
  );
  await steps.step(
    support,
    denied,
    { step: "wait", waitingFor: "customer", note: "طلبنا منه صورة باب البيت والحارس" },
    META,
  );

  const damaged = await report(supervisor, "damaged_at_door", "علبة العطر مكسورة داخل الغلاف.");
  await compensations.propose(
    support,
    damaged,
    {
      reason: "partial",
      basis: "agreed",
      amount: 25_000,
      isMass: false,
      note: "صور التغليف عندنا سليمة، والكسر حدث في النقل. وافق التاجر على المبلغ.",
    },
    META,
  );

  const swapped = await report(supervisor, "wrong_content", "وصل حذاء قياس 38 والمطلوب 41.");
  const claim = await compensations.propose(
    support,
    swapped,
    {
      reason: "partial",
      basis: "invoice",
      amount: 18_000,
      isMass: false,
      note: "تبدّل مع شحنة أخرى في مخزننا، وفاتورة التاجر مرفقة.",
    },
    META,
  );
  await compensations.step(
    manager,
    claim,
    { step: "approve", note: "الخطأ عندنا، والمبلغ كما في فاتورته" },
    META,
  );

  await report(manager, "false_failure", "الزبون لم يتصل به أحد، والمندوب كتب «لا يرد».");
  await report(supervisor, "false_failure", "سُجل تعثر في وقت كان الزبون فيه في البيت.");
}

const setDue = (db: Db, id: number, fromNow: number) =>
  db.asSystem((tx) =>
    tx
      .update(cases)
      .set({ dueAt: new Date(Date.now() + fromNow) })
      .where(eq(cases.id, id)),
  );

/** أحدث ما سُلّم وليست له قضية */
export async function deliveredIn(db: Db, branchId: number, count: number): Promise<string[]> {
  const rows = await db.asSystem((tx) =>
    tx
      .select({ number: shipments.number })
      .from(shipments)
      .where(
        and(
          eq(shipments.status, "delivered"),
          eq(shipments.currentBranchId, branchId),
          notExists(tx.select().from(cases).where(eq(cases.shipmentId, shipments.id))),
        ),
      )
      .orderBy(desc(shipments.id))
      .limit(count),
  );
  return rows.map(({ number }) => number);
}

/** تسليم أُلغي بعد أن عُدّ نقده، فصار أمانة تنتظر من يقرر لمن هي */
async function cancelCounted(db: Db, branchId: number, manager: Actor): Promise<void> {
  const events = demoEvents();
  events.onShipment(followMoney);
  const [counted] = await db.asSystem((tx) =>
    tx
      .select({ number: shipments.number })
      .from(merchantDues)
      .innerJoin(shipments, eq(shipments.id, merchantDues.shipmentId))
      .where(
        and(
          eq(merchantDues.kind, "delivery"),
          eq(merchantDues.branchId, branchId),
          eq(shipments.status, "delivered"),
          isNotNull(merchantDues.closingId),
          isNotNull(merchantDues.cashAt),
          gt(merchantDues.cash, 0),
        ),
      )
      .orderBy(desc(merchantDues.id))
      .limit(1),
  );
  if (!counted) throw new Error("no counted delivery for a demo deposit");
  await new OperationsService(db, events).perform(manager, counted.number, {
    requestId: randomUUID(),
    operation: "cancel_delivery",
    note: "رقم الزبون مغلق، والجيران يقولون إنه مسافر منذ أسبوع",
  });
}
