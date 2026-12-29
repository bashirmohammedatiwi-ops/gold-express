/** ما ينتظر الناس في شاشات المال اليوم. يمر كله من الخدمات نفسها، فله سجله وقيوده */
import { dayOfText, daysAgo, type ExpenseCategory, isoDayOf, notesOf } from "@dahab/shared";
import { and, eq } from "drizzle-orm";
import type { Db } from "../../db/client.ts";
import { merchantMembers, merchants } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { balance } from "../../lib/ledger.ts";
import type { Member } from "../../lib/member.ts";
import { AdvancesService } from "../../modules/advances/advances.service.ts";
import { BoxFlagsService } from "../../modules/branch-cash/box-flags.service.ts";
import { ClosingsService } from "../../modules/cash/closings.service.ts";
import { cashDesk } from "../../modules/cash/desk.ts";
import { EarlyPayService } from "../../modules/early-pay/early-pay.service.ts";
import { ExpensesService } from "../../modules/expenses/expenses.service.ts";
import { checkLedger } from "../../modules/ledger-checks/nightly.ts";
import { OwnMoneyService } from "../../modules/merchant-money/own-money.service.ts";
import { loadMember } from "../../modules/merchant-team/places.ts";
import { OfficialFeesService } from "../../modules/official-fees/official-fees.service.ts";
import { PayoutsService } from "../../modules/payouts/payouts.service.ts";
import { TransfersService } from "../../modules/transfers/transfers.service.ts";
import { WorkRulesService } from "../../modules/work-rules/work-rules.service.ts";
import { actorFrom, META } from "./actors.ts";
import type { DemoCompany } from "./company.ts";

const COMPANY_LIMIT = 50_000_000;
const CEILING = 500_000;

interface Scene {
  db: Db;
  admin: Actor;
  treasurer: Actor;
  /** موظفو النجف */
  manager: Actor;
  cashier: Actor;
  supervisor: Actor;
  courier: Actor;
  najafId: number;
  otherBranchId: number;
}

export async function addMoneyScenes(
  db: Db,
  { people, najaf, branches }: DemoCompany,
  merchantIds: number[],
): Promise<void> {
  const basra = branches.find(({ code }) => code === "BSR");
  if (!basra) throw new Error("no demo branch BSR");
  const scene: Scene = {
    db,
    admin: actorFrom(people.admin),
    treasurer: actorFrom(people.treasurer),
    manager: actorFrom(people.najafManager),
    cashier: actorFrom(people.najafCashier),
    supervisor: actorFrom(people.najafSupervisor),
    courier: actorFrom(people.najafCourier),
    najafId: najaf.id,
    otherBranchId: basra.id,
  };
  await addDifference(scene);
  await addTransfers(scene);
  await addPayouts(scene, merchantIds);
  await setRules(scene);
  await addExpenses(scene);
  await addOfficialFees(scene);
  await addFlag(scene);
  await addEarlyPay(scene, merchantIds);
  await addAdvances(scene, merchantIds);
  // يثبت أن ما كُتب جملة واحدة متوازن، ويظهر في شاشة الفحص
  const results = await db.asSystem((tx) => checkLedger(tx, isoDayOf(new Date())));
  const wrong = results.filter(({ failures }) => failures > 0);
  if (wrong.length > 0) throw new Error(`demo ledger is wrong: ${JSON.stringify(wrong)}`);
}

/**
 * مندوب نقص نقده 5,000 في عدّين، وأُقفل بحضور المشرف. وقضيته تنتظر قرار المدير.
 * ليلاً ينتظر العدّ من أنهى يومه، وصباحاً كلهم في الخارج، ومعهم نقد أمس.
 */
async function addDifference({ db, cashier, supervisor, najafId }: Scene): Promise<void> {
  const closings = new ClosingsService(db);
  const desk = await cashDesk(db, cashier, najafId);
  // للمعاملة اتصال واحد. يكفينا أول مندوب يصلح للمثال بترتيب الكشف.
  const waiting = await db.asSystem(async (tx) => {
    for (const { state, courierId } of desk) {
      if (state !== "waiting" && state !== "out") continue;
      const owner = { userId: courierId };
      const cash = await balance(tx, "courier_cash", owner);
      const expected = cash - (await balance(tx, "courier_commission", owner));
      if (expected > 5000) return { courierId, expected };
    }
    return undefined;
  });
  if (!waiting) throw new Error("no courier with cash for the demo shortage");
  const { courierId, expected } = waiting;
  const notes = notesOf(expected - 5000);
  const { id } = await closings.count(cashier, courierId, { notes }, META);
  await closings.count(cashier, courierId, { notes }, META);
  await closings.witness(supervisor, id, "عُدّ مرتين أمامه", META);
}

/** توريد مختوم ينتظر شاهداً، وتمويل أمرت به الإدارة لفرع آخر */
async function addTransfers(scene: Scene): Promise<void> {
  const { db, admin, manager, cashier, supervisor, courier, najafId, otherBranchId } = scene;
  const transfers = new TransfersService(db);
  const remit = await transfers.create(manager, { kind: "remit", branchId: najafId }, META);
  const box = await db.asSystem((tx) =>
    balance(tx, "cash_box", { branchId: najafId, userId: cashier.id }),
  );
  await transfers.count(cashier, remit.id, notesOf(Math.max(1000, box - 500_000)));
  await transfers.pack(cashier, remit.id, {
    seal: "S-9001",
    carrierId: courier.id,
    witnessIds: [supervisor.id, manager.id],
  });
  await transfers.witness(supervisor, remit.id);
  await transfers.create(admin, { kind: "fund", branchId: otherBranchId, amount: 3_000_000 }, META);
}

/** دفعة في كل خطوة: طلبها محاسب التاجر وتنتظر الموافقة، وجاهزة للتسليم، ومع المندوب، ومدفوعة */
async function addPayouts(scene: Scene, merchantIds: number[]): Promise<void> {
  const { db, manager, cashier, courier } = scene;
  const payouts = new PayoutsService(db);
  const [mine, ready, out] = merchantIds;
  if (!mine || !ready || !out) throw new Error("demo needs three merchants");
  const create = (merchantId: number, method: "at_branch" | "sent", amount: number | null = null) =>
    payouts.create(cashier, { merchantId, amount, method }, META);
  const paid = await create(mine, "at_branch", 300_000);
  await payouts.approve(manager, paid.id, META);
  await payouts.handOver(cashier, paid.id, "سيف كاظم", META);
  await db.asSystem((tx) =>
    tx
      .update(merchants)
      .set({ payoutReceivers: ["سيف كاظم"] })
      .where(eq(merchants.id, mine)),
  );
  const asked = await new OwnMoneyService(db).ask(
    await accountantOf(db, mine),
    { requestId: crypto.randomUUID(), amount: null, method: "at_branch" },
    META,
  );
  await payouts.review(cashier, asked.id, META);
  await payouts.approve(manager, (await create(ready, "at_branch")).id, META);
  const { id } = await create(out, "sent");
  await payouts.approve(manager, id, META);
  await payouts.send(cashier, id, courier.id, META);
}

const accountantOf = (db: Db, merchantId: number): Promise<Member> =>
  db.asSystem(async (tx) => {
    const [found] = await tx
      .select({ id: merchantMembers.id })
      .from(merchantMembers)
      .where(
        and(eq(merchantMembers.merchantId, merchantId), eq(merchantMembers.job, "accountant")),
      );
    const accountant = found && (await loadMember(tx, found.id));
    if (!accountant) throw new Error("no accountant for the demo payouts");
    return accountant;
  });

/** أرقام النجف تناسب أياماً عشرة: لا يبلغ تاجر مئة شحنة، ولا يبلغ حقه مليونين في كل ساعة */
async function setRules({ db, admin, najafId }: Scene): Promise<void> {
  const rules = { advanceHistory: 30, payoutLimit: 1_000_000 };
  await new WorkRulesService(db).set(admin, { branchId: najafId, rules, daysOff: null }, META);
}

async function addExpenses({ db, manager, cashier, najafId }: Scene): Promise<void> {
  const expenses = new ExpensesService(db);
  const spend = (category: ExpenseCategory, amount: number, description: string, ago: number) =>
    expenses.create(
      cashier,
      {
        ...{ branchId: najafId, category, amount, description, receipt: null },
        spentOn: dayOfText(daysAgo(ago)),
      },
      META,
    );
  // فاتورة وصلت متأخرة: يومها قبل يوم إدخالها ودفعها
  for (const { id } of [
    await spend("utilities", 90_000, "فاتورة الكهرباء", 12),
    await spend("supplies", 45_000, "أكياس وأشرطة لاصقة", 2),
  ]) {
    await expenses.approve(manager, id, META);
    await expenses.pay(cashier, id, META);
  }
  const refused = await spend("hospitality", 60_000, "ضيافة اجتماع التجار", 1);
  await expenses.reject(manager, refused.id, "تُدفع من حصة الشهر القادم", META);
  await spend("fuel", 75_000, "وقود سيارة التوزيع", 0);
}

/** أسماء وأرقام للتجربة، لا الرسوم الحقيقية */
async function addOfficialFees({ db, admin }: Scene): Promise<void> {
  const fees = new OfficialFeesService(db);
  const startsOn = "2026-01-01";
  await fees.add(admin, { name: "رسم الشحنة", kind: "per_shipment", value: 250, startsOn }, META);
}

async function addFlag({ db, manager, najafId }: Scene): Promise<void> {
  const flags = new BoxFlagsService(db);
  const { items } = await flags.moves(manager, { branchId: najafId });
  const closing = items.find(({ kind }) => kind === "courier_closing");
  if (!closing) return;
  await flags.flag(manager, { entryId: closing.entryId, reason: "أقل من عدد شحناته" }, META);
}

/** تاجر يعمل بسقف، وآخر ينتظر طلبه قرار الإدارة */
async function addEarlyPay(scene: Scene, merchantIds: number[]): Promise<void> {
  const { db, admin, manager } = scene;
  const earlyPays = new EarlyPayService(db);
  const [active, requested] = merchantIds;
  if (!active || !requested) throw new Error("demo needs two merchants");
  await earlyPays.setLimit(admin, COMPANY_LIMIT, META);
  const terms = { ceiling: CEILING, note: "يرسل كل يوم ونقده يصل كاملاً" };
  const { id } = await earlyPays.request(manager, active, terms, META);
  await earlyPays.approve(admin, id, { ceiling: CEILING, note: "تاجر معروف منذ سنوات" }, META);
  await earlyPays.request(manager, requested, terms, META);
}

/** مفتوحة هنا للتجربة وحدها: تاجر يسدد سلفته، وآخر ينتظر طلبه الإدارة */
async function addAdvances(scene: Scene, merchantIds: number[]): Promise<void> {
  const { db, admin, manager, cashier } = scene;
  const advances = new AdvancesService(db);
  const [, , , open, requested] = merchantIds;
  if (!open || !requested) throw new Error("demo needs five merchants");
  await advances.setLimit(admin, COMPANY_LIMIT, META);
  const ask = async (merchantId: number) => {
    await advances.setTerms(admin, merchantId, { ceiling: 3_000_000, note: "تاجر معروف" }, META);
    const amount = (await advances.ofMerchant(admin, merchantId)).quote?.ceiling ?? 0;
    const note = "شحناته ثابتة ويريد أن يشتري بضاعة الموسم";
    return advances.request(manager, merchantId, { amount, note }, META);
  };
  const { id, amount } = await ask(open);
  await advances.step(admin, id, { step: "approve", amount, note: null }, META);
  await advances.step(
    cashier,
    id,
    { step: "pay", amount, paper: "S-114", receiverName: "سيف كاظم" },
    META,
  );
  await advances.step(cashier, id, { step: "repay", amount: 25_000, remaining: amount }, META);
  await ask(requested);
}
