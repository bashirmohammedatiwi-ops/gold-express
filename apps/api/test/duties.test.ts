/**
 * فصل المهام في المال: كل خطوتين لا يجوز أن يفعلهما شخص واحد، ولو فعل الثانية بدور آخر وهو يغطي.
 *
 * كل سطر يُجرَّب مرتين: صاحب الخطوة الأولى يُرفض بـ 403، ثم يفعلها غيره بالدور نفسه وفي المكان نفسه
 * فتُقبل. فالرفض لأنه هو، لا لأن دوره لا يكفي.
 *
 * شاشات المال التي ليس فيها خطوتان: التقارير المالية تُقرأ فقط، وتغيير المبلغ يوافق عليه التاجر من هاتفه،
 * وتسليم الراجع يوقّعه التاجر. السلف وعند التسليم والتعويض والتحميل
 * في اختبار كل منها.
 */
import {
  type BoxFlag,
  type BoxMove,
  type CashClosing,
  type Cover,
  type Me,
  notesOf,
  type PayoutDetail,
  type TransferDetail,
} from "@dahab/shared";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { type BranchWork, createBranchWork, inDays } from "./branch-work.ts";
import { deliverBy, putInBox, resetMoney } from "./money.ts";
import type { Person } from "./world.ts";

interface Employee extends Person {
  cookie: string;
}
/** من يفعل الخطوتين: دور في عمله، ودور آخر يغطي به فرع البصرة */
interface Doer extends Employee {
  coverId: number;
}
type Hat = "home" | "cover";

let w: BranchWork;
let admin: string;
let manager: string;
let cashier: Employee;
let colleague: Employee;
let treasurer: Employee;
let treasurer2: string;
let otherManager: string;
/** محاسب البصرة، ويغطي مديرها */
let accountant: Doer;
/** محاسب في الإدارة العامة، ويغطي محاسب البصرة */
let office: Doer;
/** من الإدارة العامة، ويغطي محاسب البصرة */
let director: Doer;
/** من الإدارة العامة، ويغطي مدير البصرة */
let deputy: Doer;

const hired = async (...about: Parameters<BranchWork["addPerson"]>): Promise<Employee> => {
  const person = await w.addPerson(...about);
  return { ...person, cookie: await w.signIn(person) };
};
const covering = async (person: Employee, role: string): Promise<Doer> => {
  const res = await w.call(admin, "POST", "/api/covers", {
    ...{ userId: person.id, role, branchIds: [w.basra.id] },
    ...{ startsOn: inDays(0), endsOn: inDays(6), reason: "إجازة" },
  });
  expect(res.statusCode, res.body).toBe(201);
  return { ...person, coverId: res.json<Cover[]>()[0]?.id ?? 0 };
};

beforeAll(async () => {
  w = await createBranchWork();
  ({ admin, manager } = w.cookies);
  const inBasra = { branchId: w.basra.id };
  cashier = await hired("accountant", "branch", inBasra);
  colleague = await hired("accountant", "branch", inBasra);
  treasurer = await hired("accountant", "company");
  treasurer2 = (await hired("accountant", "company")).cookie;
  otherManager = (await hired("branch_manager", "branch", inBasra)).cookie;
  accountant = await covering(await hired("accountant", "branch", inBasra), "branch_manager");
  office = await covering(await hired("accountant", "company"), "accountant");
  director = await covering(await hired("hq_admin", "company"), "accountant");
  deputy = await covering(await hired("hq_admin", "company"), "branch_manager");
});
beforeEach(() => resetMoney(w));
afterAll(() => w.close());

const post = (cookie: string, path: string, body?: object) =>
  w.call(cookie, "POST", `/api/${path}`, body);
const posted = async <T>(cookie: string, path: string, body?: object): Promise<T> => {
  const res = await post(cookie, path, body);
  expect([200, 201], `${path}: ${res.body}`).toContain(res.statusCode);
  return res.json<T>();
};
const wear = async ({ cookie, coverId }: Doer, hat: Hat) => {
  const work = { coverId: hat === "cover" ? coverId : null };
  await w.must(cookie, "PUT", "/api/auth/work", work);
};
const roleOf = async (cookie: string) => {
  const { user } = await w.must<Me>(cookie, "GET", "/api/auth/me");
  return `${user.role} ${user.scope} ${user.branchId}`;
};

let phone = 7_806_000_000;
/** تاجر من البصرة سُلّمت له شحنة ووصل نقدها، ويُطلب له كل ماله */
async function askedPayout(by: string, method = "at_branch"): Promise<number> {
  const merchant = await w.must<{ id: number }>(admin, "POST", "/api/merchants", {
    ...{ name: "أزياء البصرة", phone: `0${phone++}`, branchId: w.basra.id },
    ...{ address: null, goodsType: null, allowOpen: false },
  });
  const number = await w.stored();
  await w.owner.query("update shipments set merchant_id = $1, store_id = null where number = $2", [
    merchant.id,
    number,
  ]);
  await deliverBy(w, w.people.courier, w.cookies.courier, number, 50_000);
  await w.closeDay(w.people.courier);
  await posted(w.cookies.witness, `couriers/${w.people.courier.id}/cash-counts`, {
    notes: notesOf(48_000),
  });
  const payout = { merchantId: merchant.id, amount: null, method };
  return (await posted<PayoutDetail>(by, "payouts", payout)).id;
}
const setRule = (rules: object) =>
  w.must(admin, "PUT", "/api/work-rules", { branchId: null, rules, daysOff: null });
const RECEIVER = { receiverName: "علي حسن" };

const EXPENSE = {
  ...{ branchId: null, category: "fuel", amount: 25_000, description: "وقود سيارة الفرع" },
  receipt: null,
};
const askedExpense = async (by: string) =>
  (await posted<{ id: number }>(by, "expenses", EXPENSE)).id;

const orderRemit = async (by: string) =>
  (
    await posted<TransferDetail>(by, "cash-transfers", {
      kind: "remit",
      branchId: w.basra.id,
    })
  ).id;
/** يعدّه ويختمه ويشهد عليه اثنان، ويخرج */
async function sendOff(id: number, sender: string, amount: number, witness?: Employee) {
  await posted(sender, `cash-transfers/${id}/count`, { notes: notesOf(amount) });
  const { carriers, candidates } = await w.must<TransferDetail>(
    sender,
    "GET",
    `/api/cash-transfers/${id}`,
  );
  const others = candidates.filter((person) => person.id !== witness?.id);
  await posted(sender, `cash-transfers/${id}/parcel`, {
    seal: `S-${id}`,
    carrierId: carriers[0]?.id,
    witnessIds: [witness?.id ?? others[1]?.id, others[0]?.id],
  });
  if (witness) await posted(witness.cookie, `cash-transfers/${id}/witness`);
  await w.owner.query("update cash_transfer_witnesses set confirmed_at = now()");
  await posted(sender, `cash-transfers/${id}/send`);
}
const received = (amount: number) => ({ notes: notesOf(amount) });
const ACCEPT = { note: "عددته أمامه" };

/** سلّم المندوب شحنة، وعُدّ نقده بفرق عن 48,000. يعيد العدّ مفتوحاً */
async function countedWrong(by: string, off: number): Promise<CashClosing> {
  await deliverBy(w, w.people.courier, w.cookies.courier, await w.stored(), 50_000);
  await w.closeDay(w.people.courier);
  return posted(by, `couriers/${w.people.courier.id}/cash-counts`, {
    notes: notesOf(48_000 + off),
  });
}
/** ووافق المندوب، ففُتحت للفرق قضية */
async function difference(by: string, amount: number): Promise<number> {
  const { id } = await countedWrong(by, amount);
  const { caseId } = await posted<CashClosing>(w.cookies.courier, `cash-closings/${id}/answer`, {
    answer: "agreed",
  });
  return caseId ?? 0;
}
const decide = (id: number, decision: string) => (cookie: string) =>
  post(cookie, `cases/${id}/decision`, { decision, note: "السبب مكتوب" });

const boxWith = (person: Employee, amount: number) => putInBox(w, person.id, w.basra.id, amount);
const checked = (cookie: string, amount: number) =>
  posted<{ id: number }>(cookie, "box-checks", { notes: notesOf(amount) });
const lastMove = async (): Promise<number> => {
  const { items } = await w.must<{ items: BoxMove[] }>(
    manager,
    "GET",
    `/api/box-moves?branchId=${w.basra.id}`,
  );
  return items[0]?.entryId ?? 0;
};
async function flagged(entryId: number): Promise<number> {
  await posted(manager, "box-flags", { entryId, reason: "لمن خرج هذا؟" });
  const { items } = await w.must<{ items: BoxFlag[] }>(manager, "GET", "/api/box-flags?open=true");
  return items[0]?.id ?? 0;
}
const explain = (by: string, id: number) =>
  posted(by, `box-flags/${id}/explain`, { explanation: "وصلها في الملف" });

type Attempt = (cookie: string) => ReturnType<typeof post>;
interface Pair {
  rule: string;
  who: () => Doer;
  firstAs: Hat;
  secondAs: Hat;
  /** بدور الخطوة الثانية ومكانها، ولم يفعل الأولى */
  other: () => string;
  /** يفعل الأولى باسمه، ويعيد كيف تُطلب الثانية */
  start: (mine: string) => Promise<Attempt>;
}
const branchHats = { who: () => accountant, firstAs: "home", secondAs: "cover" } as const;
const branchHatsBack = { who: () => accountant, firstAs: "cover", secondAs: "home" } as const;
const byManager = { other: () => otherManager };
const byCashier = { other: () => cashier.cookie };

const PAIRS: Pair[] = [
  // الدفعات
  {
    rule: "من أعدّ دفعة لا يوافق عليها",
    ...{ ...branchHats, ...byManager },
    start: async (mine) => {
      const id = await askedPayout(mine);
      return (cookie) => post(cookie, `payouts/${id}/approve`);
    },
  },
  {
    rule: "من راجع دفعة لا يوافق عليها",
    ...{ ...branchHats, ...byManager },
    start: async (mine) => {
      const id = await askedPayout(manager);
      await posted(mine, `payouts/${id}/review`);
      return (cookie) => post(cookie, `payouts/${id}/approve`);
    },
  },
  {
    rule: "من وافق أولاً على دفعة كبيرة لا يوافق ثانية",
    ...{ who: () => deputy, firstAs: "cover", secondAs: "home", other: () => admin },
    start: async (mine) => {
      await setRule({ payoutLimit: 10_000 });
      const id = await askedPayout(cashier.cookie);
      await posted(mine, `payouts/${id}/approve`);
      return (cookie) => post(cookie, `payouts/${id}/approve`);
    },
  },
  {
    rule: "من وافق على دفعة لا يسلّمها للتاجر",
    ...{ ...branchHatsBack, ...byCashier },
    start: async (mine) => {
      const id = await askedPayout(colleague.cookie);
      await posted(mine, `payouts/${id}/approve`);
      await boxWith(accountant, 100_000);
      await boxWith(cashier, 100_000);
      return (cookie) => post(cookie, `payouts/${id}/hand-over`, RECEIVER);
    },
  },
  {
    rule: "من وافق على دفعة لا يرسلها مع مندوب",
    ...{ ...branchHatsBack, ...byCashier },
    start: async (mine) => {
      const id = await askedPayout(colleague.cookie, "sent");
      await posted(mine, `payouts/${id}/approve`);
      await boxWith(accountant, 100_000);
      await boxWith(cashier, 100_000);
      const carrier = { carrierId: w.people.courier.id };
      return (cookie) => post(cookie, `payouts/${id}/send`, carrier);
    },
  },
  {
    rule: "من أخرج نقد دفعة لا يؤكد أنها وصلت",
    ...{ ...branchHats, ...byManager },
    start: async (mine) => {
      const id = await askedPayout(colleague.cookie, "sent");
      await posted(manager, `payouts/${id}/approve`);
      await boxWith(accountant, 100_000);
      await posted(mine, `payouts/${id}/send`, { carrierId: w.people.courier.id });
      return (cookie) => post(cookie, `payouts/${id}/confirm`, RECEIVER);
    },
  },
  // المصروف
  {
    rule: "من أعدّ مصروفاً لا يوافق عليه",
    ...{ ...branchHats, ...byManager },
    start: async (mine) => {
      const id = await askedExpense(mine);
      return (cookie) => post(cookie, `expenses/${id}/approve`);
    },
  },
  {
    rule: "من وافق على مصروف لا يدفعه",
    ...{ ...branchHatsBack, ...byCashier },
    start: async (mine) => {
      const id = await askedExpense(colleague.cookie);
      await posted(mine, `expenses/${id}/approve`);
      await boxWith(accountant, 100_000);
      await boxWith(cashier, 100_000);
      return (cookie) => post(cookie, `expenses/${id}/pay`);
    },
  },
  // نقل النقد
  {
    rule: "من أمر بتوريد لا يعدّه ليرسله",
    ...{ ...branchHatsBack, ...byCashier },
    start: async (mine) => {
      const id = await orderRemit(mine);
      await boxWith(accountant, 1_500_000);
      await boxWith(cashier, 1_500_000);
      return (cookie) => post(cookie, `cash-transfers/${id}/count`, received(1_000_000));
    },
  },
  {
    rule: "من أرسل توريداً من الفرع لا يستلمه في الإدارة",
    ...{ who: () => office, firstAs: "cover", secondAs: "home", other: () => treasurer2 },
    start: async (mine) => {
      await boxWith(office, 1_500_000);
      const id = await orderRemit(manager);
      await sendOff(id, mine, 1_000_000);
      return (cookie) => post(cookie, `cash-transfers/${id}/receive`, received(1_000_000));
    },
  },
  {
    rule: "من أرسل توريداً لا يشهد على فرقه",
    ...{ who: () => office, firstAs: "cover", secondAs: "home", other: () => treasurer2 },
    start: async (mine) => {
      await boxWith(office, 1_500_000);
      const id = await orderRemit(manager);
      await sendOff(id, mine, 1_000_000);
      await posted(treasurer.cookie, `cash-transfers/${id}/receive`, received(990_000));
      return (cookie) => post(cookie, `cash-transfers/${id}/accept`, ACCEPT);
    },
  },
  {
    rule: "من استلم توريداً ناقصاً لا يشهد على فرقه",
    ...{ who: () => office, firstAs: "home", secondAs: "home", other: () => treasurer2 },
    start: async (mine) => {
      await boxWith(cashier, 1_500_000);
      const id = await orderRemit(manager);
      await sendOff(id, cashier.cookie, 1_000_000);
      await posted(mine, `cash-transfers/${id}/receive`, received(990_000));
      return (cookie) => post(cookie, `cash-transfers/${id}/accept`, ACCEPT);
    },
  },
  {
    rule: "من شهد على خروج التوريد لا يستلمه، فهو يعرف مبلغه",
    ...{ who: () => office, firstAs: "cover", secondAs: "home", other: () => treasurer2 },
    start: async () => {
      await boxWith(cashier, 1_500_000);
      const id = await orderRemit(manager);
      await sendOff(id, cashier.cookie, 1_000_000, office);
      return (cookie) => post(cookie, `cash-transfers/${id}/receive`, received(1_000_000));
    },
  },
  {
    rule: "من أمر بتمويل فرع لا يستلمه فيه",
    ...{ who: () => director, firstAs: "home", secondAs: "cover", ...byCashier },
    start: async (mine) => {
      await putInBox(w, treasurer.id, null, 1_000_000);
      const { id } = await posted<TransferDetail>(mine, "cash-transfers", {
        ...{ kind: "fund", branchId: w.basra.id, amount: 600_000 },
      });
      await sendOff(id, treasurer.cookie, 600_000);
      return (cookie) => post(cookie, `cash-transfers/${id}/receive`, received(600_000));
    },
  },
  // نقد المندوب وفروقه
  {
    rule: "من عدّ نقد مندوب لا يشهد على عدّه",
    ...{ ...branchHats, ...byManager },
    start: async (mine) => {
      const { id } = await countedWrong(mine, -10_000);
      return (cookie) => post(cookie, `cash-closings/${id}/witness`, { note: "هاتفه معطل" });
    },
  },
  {
    rule: "من عدّ نقد مندوب ناقصاً لا يحمّل النقص على الشركة",
    ...{ ...branchHats, ...byManager },
    start: async (mine) => decide(await difference(mine, -10_000), "company_bears"),
  },
  {
    rule: "من عدّ زيادة لا يوافق على إخراجها",
    ...{ ...branchHats, ...byManager },
    start: async (mine) => decide(await difference(mine, 2000), "approve_return"),
  },
  {
    rule: "من وافق على إعادة زيادة لا يصرفها",
    ...{ ...branchHatsBack, ...byCashier },
    start: async (mine) => {
      const id = await difference(cashier.cookie, 2000);
      await decide(id, "approve_return")(mine);
      return decide(id, "cash_returned");
    },
  },
  {
    rule: "من ألغى تسليماً فصار نقده أمانة لا يصرفها",
    ...{ ...branchHatsBack, ...byCashier },
    start: async (mine) => {
      const number = await w.stored();
      await deliverBy(w, w.people.courier, w.cookies.courier, number, 50_000);
      await w.closeDay(w.people.courier);
      const notes = notesOf(48_000);
      await posted(cashier.cookie, `couriers/${w.people.courier.id}/cash-counts`, { notes });
      await w.mustAct(mine, number, "cancel_delivery", { note: "لم يستلمها" });
      const { rows } = await w.owner.query("select id from cases where kind = 'cash_surplus'");
      await decide(rows[0].id, "approve_return")(manager);
      await boxWith(cashier, 100_000);
      return decide(rows[0].id, "cash_returned");
    },
  },
  // الصناديق ويوم الفرع
  {
    rule: "صاحب الصندوق لا ينهي يوم الفرع",
    ...{ ...branchHats, ...byManager },
    start: async (mine) => {
      await boxWith(accountant, 300_000);
      await checked(mine, 300_000);
      return (cookie) => post(cookie, "branch-days", { branchId: w.basra.id, note: null });
    },
  },
  {
    rule: "صاحب الصندوق لا يحمّل نقصه على الشركة",
    ...{ ...branchHats, ...byManager },
    start: async (mine) => {
      await boxWith(accountant, 300_000);
      const { id } = await checked(mine, 290_000);
      const { caseId } = await posted<{ caseId: number }>(mine, `box-checks/${id}/accept`, {
        note: "عددته مرتين",
      });
      return decide(caseId, "company_bears");
    },
  },
  {
    rule: "صاحب الصندوق لا يلغي جرده بعد أن ثبّته",
    ...{ ...branchHats, ...byManager },
    start: async (mine) => {
      await boxWith(accountant, 300_000);
      const { id } = await checked(mine, 300_000);
      await w.owner.query("update box_checks set closed_at = now() - interval '10 minutes'");
      return (cookie) => post(cookie, `box-checks/${id}/undo`, { note: "جُرد خطأ" });
    },
  },
  {
    rule: "من عدّ صندوق غائب لا يشهد على عدّه",
    ...{ ...branchHatsBack, ...byCashier },
    start: async (mine) => {
      await boxWith(colleague, 300_000);
      const { id } = await posted<{ id: number }>(mine, "absent-boxes", {
        ...{ ownerId: colleague.id, branchId: w.basra.id, notes: notesOf(290_000) },
      });
      const body = { takesCash: false, note: "صاحبه في المستشفى" };
      return (cookie) => post(cookie, `box-checks/${id}/witness`, body);
    },
  },
  {
    rule: "من عدّ صندوق غائب ناقصاً لا يحمّل النقص على الشركة",
    ...{ who: () => accountant, firstAs: "cover", secondAs: "cover", ...byManager },
    start: async (mine) => {
      await boxWith(colleague, 300_000);
      const { id } = await posted<{ id: number }>(mine, "absent-boxes", {
        ...{ ownerId: colleague.id, branchId: w.basra.id, notes: notesOf(290_000) },
      });
      const { caseId } = await posted<{ caseId: number }>(
        w.cookies.supervisor,
        `box-checks/${id}/witness`,
        { takesCash: false, note: "صاحبه في المستشفى" },
      );
      return decide(caseId, "company_bears");
    },
  },
  {
    rule: "من وضّح حركة لا يغلق الملاحظة عليها",
    ...{ ...branchHats, ...byManager },
    start: async (mine) => {
      await boxWith(colleague, 300_000);
      const id = await flagged(await lastMove());
      await explain(mine, id);
      return (cookie) => post(cookie, `box-flags/${id}/clear`);
    },
  },
  {
    rule: "من فعل الحركة لا يغلق الملاحظة عليها، ولو وضّحها زميله",
    ...{ ...branchHats, ...byManager },
    start: async (mine) => {
      await boxWith(accountant, 100_000);
      const expense = await askedExpense(colleague.cookie);
      await posted(manager, `expenses/${expense}/approve`);
      await posted(mine, `expenses/${expense}/pay`);
      const id = await flagged(await lastMove());
      await explain(colleague.cookie, id);
      return (cookie) => post(cookie, `box-flags/${id}/clear`);
    },
  },
];

test.each(PAIRS)("$rule", async ({ who, firstAs, secondAs, other, start }) => {
  const doer = who();
  await wear(doer, firstAs);
  const attempt = await start(doer.cookie);
  await wear(doer, secondAs);
  expect(await roleOf(doer.cookie)).toBe(await roleOf(other()));

  const mine = await attempt(doer.cookie);
  expect(mine.statusCode, mine.body).toBe(403);
  const theirs = await attempt(other());
  expect(theirs.statusCode, theirs.body).toBe(200);
});

test("من سلّم شحنة لا يلغي تسليمها ولا يرجع قطعة منها، فنقدها عليه", async () => {
  await w.must(admin, "POST", "/api/roles", {
    ...{ label: "مندوب ومدير", hint: "يوصل ويحل مشاكل الشحنات", scopes: ["branch"] },
    permissions: [
      ...["dashboard.use", "branches.read", "merchants.read", "shipments.read"],
      ...["shipments.carry", "shipments.resolve"],
    ],
    ...{ grants: [], requiresMfa: true },
  });
  const { rows } = await w.owner.query("select key from roles where label = 'مندوب ومدير'");
  const both = await hired(rows[0].key, "branch", { branchId: w.basra.id });
  const number = await w.stored();
  await w.goOut(both, number);
  await w.mustAct(both.cookie, number, "deliver");
  for (const operation of ["cancel_delivery", "correct_delivery"]) {
    const res = await w.act(both.cookie, number, operation, { note: "سُجلت خطأ" });
    expect(res.statusCode, res.body).toBe(403);
    expect(res.json().message).toContain("غيرك");
  }
  expect((await w.act(manager, number, "correct_delivery", { note: "خطأ" })).statusCode).toBe(200);
});
