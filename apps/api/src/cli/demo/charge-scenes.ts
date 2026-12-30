/** تحميل الموظفين في ثلاث خطوات: ينتظر قرار الإدارة، ويسدد أقساطه، وينتظر رد صاحبه */
import { and, asc, eq } from "drizzle-orm";
import type { Db } from "../../db/client.ts";
import { users } from "../../db/schema/index.ts";
import { CaseStepsService } from "../../modules/cases/case-steps.service.ts";
import { ChargesService } from "../../modules/charges/charges.service.ts";
import { CompensationsService } from "../../modules/compensations/compensations.service.ts";
import { OperationsService } from "../../modules/shipments/operations.service.ts";
import { actorFrom, META } from "./actors.ts";
import type { DemoCompany } from "./company.ts";
import { demoEvents } from "./demo-events.ts";
import { deliveredIn } from "./problem-scenes.ts";

interface Loss {
  userId: string;
  what: string;
  amount: number;
  reason: string;
}

export async function addChargeScenes(db: Db, { people, najaf }: DemoCompany): Promise<void> {
  const admin = actorFrom(people.admin);
  const manager = actorFrom(people.najafManager);
  const cashier = actorFrom(people.najafCashier);
  const support = actorFrom(people.najafSupport);
  const steps = new CaseStepsService(db);
  const compensations = new CompensationsService(db, new OperationsService(db, demoEvents()));
  const charges = new ChargesService(db);
  const numbers = await deliveredIn(db, najaf.id, 3);
  const couriers = await db.asSystem((tx) =>
    tx
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.role, "courier"), eq(users.branchId, najaf.id)))
      .orderBy(asc(users.phone))
      .limit(3),
  );
  const [, careless, forgetful] = couriers;
  if (!careless || !forgetful) throw new Error("demo needs three couriers in Najaf");

  /** تعويض دخل مستحق تاجره، ثم إجراء على من تسبب به */
  const charge = async ({ userId, what, amount, reason }: Loss): Promise<number> => {
    const number = numbers.pop();
    if (!number) throw new Error("no delivered shipment for a demo charge");
    const about = { courierId: null, merchantId: null, branchId: null, value: 0 };
    const caseId = await steps.report(
      support,
      { kind: "damaged_at_door", number, note: what, ...about },
      META,
    );
    const claim = await compensations.propose(
      support,
      caseId,
      { reason: "partial", basis: "agreed", amount, isMass: false, note: what },
      META,
    );
    const agreed = { note: "الخطأ عندنا، ووافق التاجر على المبلغ" };
    await compensations.step(admin, claim, { step: "approve", ...agreed }, META);
    await compensations.step(support, claim, { step: "accept", ...agreed }, META);
    return charges.open(manager, caseId, { userId, ground: "gross_negligence", reason }, META);
  };

  const deciding = await charge({
    userId: careless.id,
    what: "ساعة وصلت مكسورة، والعلبة مبللة.",
    amount: 60_000,
    reason: "ترك الطرود في صندوق الدراجة المفتوح تحت المطر، ورآه مشرفه، ومعنا الصورة.",
  });
  await charges.step(
    manager,
    deciding,
    { step: "reply", note: "يقول إن الغطاء انكسر في الطريق ولم يجد مكاناً يقف فيه" },
    META,
  );

  const paying = await charge({
    userId: forgetful.id,
    what: "طقم أكواب وصل مكسوراً كله.",
    amount: 45_000,
    reason: "رمى الطرد من فوق السور، وتسجيل كاميرا البيت عندنا.",
  });
  await charges.step(manager, paying, { step: "reply", note: "اعترف واعتذر للزبون" }, META);
  await charges.step(
    admin,
    paying,
    {
      step: "decide",
      amount: 45_000,
      monthlyWage: 600_000,
      instalment: 15_000,
      note: "ثبت بالتسجيل",
    },
    META,
  );
  await charges.step(manager, paying, { step: "agree", paper: "ت-14" }, META);
  await charges.step(cashier, paying, { step: "pay", amount: 15_000, remaining: 45_000 }, META);

  await charge({
    userId: people.najafSupervisor.id,
    what: "هاتف وصل بشاشة مكسورة.",
    amount: 50_000,
    reason: "سلّم الطرد للمندوب مفتوحاً بلا إعادة تغليف، وعليه ملصق «قابل للكسر».",
  });
}
