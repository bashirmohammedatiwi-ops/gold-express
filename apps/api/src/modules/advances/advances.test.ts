/** الحالات المتفق عليها للسلفة: كل شحنة 50,000 وأجرتها 5,000 */
import {
  type AdvanceDetail,
  type Cover,
  type MerchantAdvance,
  type MerchantBalance,
  notesOf,
  type PayoutDetail,
} from "@dahab/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { type BranchWork, createBranchWork, inDays } from "../../../test/branch-work.ts";
import { balances, putInBox, resetMoney } from "../../../test/money.ts";
import type { Person } from "../../../test/world.ts";
import { checksSince } from "../ledger-checks/checks.ts";

let w: BranchWork;
let courier: Person;
let accountant: Person;
let admin: string;
let manager: string;
let admin2: string;
let cashier: string;
let phone = 7_805_000_000;
let shop: number;
let storeId: number;

beforeAll(async () => {
  w = await createBranchWork();
  courier = w.people.courier;
  ({ admin, manager } = w.cookies);
  accountant = await w.addPerson("accountant", "branch", { branchId: w.basra.id });
  cashier = await w.signIn(accountant);
  admin2 = await w.signIn(await w.addPerson("hq_admin", "company"));
});
beforeEach(async () => {
  await resetMoney(w);
  const merchant = await w.must<{ id: number }>(admin, "POST", "/api/merchants", {
    name: "أزياء البصرة",
    phone: `0${phone++}`,
    branchId: w.basra.id,
    address: null,
    goodsType: null,
    allowOpen: false,
  });
  shop = merchant.id;
  const store = await w.must<{ id: number }>(admin, "POST", `/api/merchants/${shop}/stores`, {
    name: "فرع النجف",
    branchId: w.najaf.id,
    address: null,
  });
  storeId = store.id;
  await w.owner.query(
    "update merchants set created_at = now() - interval '40 days' where id = $1",
    [shop],
  );
});
afterAll(() => w.close());

const post = (cookie: string, path: string, body: object) =>
  w.call(cookie, "POST", `/api/${path}`, body);
const posted = async <T>(cookie: string, path: string, body: object): Promise<T> => {
  const res = await post(cookie, path, body);
  expect(res.statusCode, res.body).toBe(200);
  return res.json<T>();
};
const setLimit = (limit = 10_000_000) => w.must(admin, "PUT", "/api/advance-limit", { limit });
const setTerms = (ceiling: number | null = 3_000_000) =>
  w.must<MerchantAdvance>(admin, "PUT", `/api/merchants/${shop}/advance`, {
    ceiling,
    note: "تاجر نعرفه",
  });
const open = async () => {
  await setLimit();
  await setTerms();
};
const page = (cookie = admin) =>
  w.must<MerchantAdvance>(cookie, "GET", `/api/merchants/${shop}/advance`);
const ceiling = async () => (await page()).quote?.ceiling;
const conditions = async () =>
  Object.fromEntries((await page()).conditions.map(({ code, isMet }) => [code, isMet]));

/** شحنات لا يهم كيف وصلت إلى حالها: نسخ من واحدة حقيقية */
const copies = async (count: number, over: Record<string, string | number>): Promise<void> => {
  const number = await w.stored({ merchantId: shop, storeId });
  const { rows } = await w.owner.query<{ name: string }>(
    `select column_name as name from information_schema.columns
     where table_name = 'shipments' and is_identity = 'NO' and column_name <> 'number'`,
  );
  const columns = rows.map(({ name }) => name);
  const values = columns.map((name) => {
    if (name === "tracking_token") return "left(md5(random()::text), 24)";
    const value = over[name];
    return value === undefined ? name : typeof value === "number" ? `${value}` : `'${value}'`;
  });
  await w.owner.query(
    `insert into shipments (number, ${columns.join(", ")})
     select number || '-' || i, ${values.join(", ")}
     from shipments, generate_series(1, $2::int) i where number = $1`,
    [number, count],
  );
  await w.owner.query("update shipments set status = 'cancelled' where number = $1", [number]);
};
/** سُلّمت ودُفعت من قبل */
const history = (count: number, over = {}) => copies(count, { status: "delivered", ...over });
const returned = (count: number) => copies(count, { status: "returned", direction: "return" });
const moving = (count: number, over = {}) => copies(count, over);

/** يسلّمها المندوب من هاتفه بإثبات كامل */
const deliver = async (count: number, isProven = true): Promise<string[]> => {
  const numbers: string[] = [];
  for (let i = 0; i < count; i++) numbers.push(await w.stored({ merchantId: shop, storeId }));
  await w.owner.query("delete from courier_days");
  await w.goOut(courier, ...numbers);
  for (const number of numbers) await w.mustAct(w.cookies.courier, number, "deliver");
  await w.owner.query("update merchant_dues set is_proven = $1 where cash_at is null", [isProven]);
  return numbers;
};
/** يقفل المندوب، ويصل نقد كل ما سلّمه */
const bringCash = async (count: number) => {
  expect((await w.closeDay(courier)).statusCode).toBe(200);
  await posted(cashier, `couriers/${courier.id}/cash-counts`, { notes: notesOf(count * 48_000) });
  await minute();
};
const minute = () => w.app.background.runNow("advances");
const nextDay = async (days = 1) => {
  await w.owner.query(
    `update advances set checked_at = checked_at - interval '1 day' * $1,
      paid_at = paid_at - interval '1 day' * $1, full_from = full_from - interval '1 day' * $1`,
    [days],
  );
  await w.app.background.runNow("advance_days");
};

const ask = (amount = 1_000_000, by = manager) =>
  posted<AdvanceDetail>(by, `merchants/${shop}/advance`, { amount, note: "تاجر قديم" });
const step = (cookie: string, id: number, body: object) =>
  posted<AdvanceDetail>(cookie, `advances/${id}/steps`, body);
const refused = async (cookie: string, id: number, body: object) => {
  const { statusCode, json } = await post(cookie, `advances/${id}/steps`, body);
  return { status: statusCode, code: json<{ code: string }>().code };
};
const approve = (id: number, amount = 1_000_000) =>
  step(admin, id, { step: "approve", amount, note: null });
const PAPER = { paper: "س-15", receiverName: "علي حسن" };
const hand = async (id: number, amount: number) => {
  await putInBox(w, accountant.id, w.basra.id, 10_000_000);
  return step(cashier, id, { step: "pay", amount, ...PAPER });
};
/** عشرون مسلّمة لم يصل مالها وأربعون قيد التوصيل، وصُرف له مليون */
const lend = async (amount = 1_000_000): Promise<number> => {
  await open();
  const { id } = await ask(amount);
  await approve(id, amount);
  await hand(id, amount);
  return id;
};
const advance = (id: number) => w.must<AdvanceDetail>(admin, "GET", `/api/advances/${id}`);
const available = async () => {
  const { available, owes } = await w.must<MerchantBalance>(
    admin,
    "GET",
    `/api/merchants/${shop}/balance`,
  );
  return available - owes;
};
const now = async (id: number) => ({
  left: (await advance(id)).remaining,
  available: await available(),
});
const payAll = async () => {
  const { id } = await posted<PayoutDetail>(cashier, "payouts", {
    merchantId: shop,
    amount: null,
    method: "at_branch",
  });
  await posted(manager, `payouts/${id}/approve`, {});
  await posted(cashier, `payouts/${id}/hand-over`, { receiverName: "علي حسن" });
};
const failures = async () => {
  const { advances, merchant_dues, zero_sum, payout_lines } = checksSince(new Date(0));
  return w.db.asSystem(async (tx) => {
    const found = [];
    for (const check of [advances, merchant_dues, zero_sum, payout_lines]) {
      found.push(...(await tx.execute(check)).rows);
    }
    return found;
  });
};

describe("السقف", () => {
  beforeEach(async () => {
    await history(240);
    await moving(40);
  });

  test("سبعون بالمئة من المسلّم وثلاثون من قيد التوصيل، ناقص الأجور وما عليه", async () => {
    await deliver(20);
    expect(await ceiling()).toBe(1_000_000);
    await w.owner.query(
      `insert into merchant_dues (kind, merchant_id, shipment_id, branch_id, amount, cash_at)
       select 'return_fee', merchant_id, id, current_branch_id, -60000, now()
       from shipments where merchant_id = $1 limit 1`,
      [shop],
    );
    expect(await ceiling()).toBe(940_000);
  });

  test("راجعه 35% ينزل نسبة قيد التوصيل إلى 15%", async () => {
    await deliver(20);
    // 260 مسلّمة و140 راجعة
    await returned(140);
    expect((await page()).quote).toMatchObject({ transitShare: 15, ceiling: 700_000 });
  });

  test("ما دُفع له «عند التسليم» لا يدخل", async () => {
    await deliver(20);
    await w.must(admin, "PUT", "/api/early-pay-limit", { limit: 10_000_000 });
    const { id } = await posted<{ id: number }>(manager, `merchants/${shop}/early-pay`, {
      ceiling: 225_000,
      note: null,
    });
    await posted(admin, `early-pays/${id}/approve`, { ceiling: 225_000, note: "نعرفه" });
    await w.owner.query("update early_pays set starts_at = now() - interval '1 day'");
    expect(await ceiling()).toBe(850_000);
  });

  test("التسليم بلا إثبات يُحسب بنسبة قيد التوصيل", async () => {
    await deliver(20, false);
    expect(await ceiling()).toBe(600_000);
  });

  test("الجديدة عند التاجر والراجعة والقديمة لا تُحسب", async () => {
    await moving(5, { status: "new" });
    await moving(5, { direction: "return" });
    expect((await page()).quote?.inTransit).toBe(2_000_000);
    await w.owner.query(
      `insert into shipment_events (at, shipment_id, type, status)
       select now() - interval '11 days', id, 'warehouse_in', 'at_warehouse'
       from shipments where merchant_id = $1 and status = 'at_warehouse' limit 10`,
      [shop],
    );
    expect((await page()).quote?.inTransit).toBe(1_500_000);
  });

  test("شحنات كثيرة بمبالغ كبيرة فجأة: تُحسب خمسة أيام بثلاثة أضعاف المتوسط", async () => {
    await w.owner.query(
      "update shipments set status = 'cancelled' where merchant_id = $1 and status = 'at_warehouse'",
      [shop],
    );
    await moving(100, { cod_amount: 400_000 });
    expect((await page()).quote).toMatchObject({ inTransit: 6_000_000, ceiling: 1_600_000 });
  });

  test("من يعدّ النقد لا يرى حساب السقف", async () => {
    expect((await page(cashier)).quote).toBeNull();
  });
});

describe("الطلب والموافقة", () => {
  beforeEach(async () => {
    await history(240);
    await moving(100);
  });

  test("مغلقة حتى تحدد الإدارة حد الشركة وتفتحها للتاجر", async () => {
    expect((await page(manager)).isOpen).toBe(false);
    const request = () =>
      post(manager, `merchants/${shop}/advance`, { amount: 100_000, note: "رأيي" });
    expect((await request()).statusCode).toBe(409);
    await setLimit();
    expect((await request()).statusCode).toBe(409);
    await setTerms();
    expect((await page(manager)).canRequest).toBe(true);
    expect((await request()).statusCode).toBe(200);
    expect((await request()).json()).toMatchObject({ code: "advance_live" });
  });

  test("لا سلفة لتاجر جديد، ولا مع قضية احتيال", async () => {
    await open();
    await w.owner.query("update merchants set created_at = now() where id = $1", [shop]);
    expect(await conditions()).toEqual({ daysWithUs: false, delivered: true, openCases: true });
    await w.owner.query(
      "update merchants set created_at = now() - interval '1 year' where id = $1",
      [shop],
    );
    await w.must(admin, "POST", "/api/cases", {
      kind: "merchant_fraud",
      number: null,
      courierId: null,
      merchantId: shop,
      branchId: w.basra.id,
      heldById: null,
      value: 0,
      note: "عناوين وهمية",
    });
    expect(await conditions()).toMatchObject({ openCases: false });
    const res = await post(manager, `merchants/${shop}/advance`, { amount: 100_000, note: "رأيي" });
    expect(res.json()).toMatchObject({ code: "conditions_unmet" });
  });

  test("توافق الإدارة وحدها، وضمن السقف وحد الشركة", async () => {
    await open();
    const { id } = await ask(500_000);
    const yes = (amount: number) => ({ step: "approve", amount, note: null });
    expect(await refused(manager, id, yes(500_000))).toMatchObject({ status: 403 });
    expect(await refused(cashier, id, yes(500_000))).toMatchObject({ status: 403 });
    // 40 شحنة: 30% من مليونين ناقص أجورها
    expect(await refused(admin, id, yes(401_000))).toMatchObject({ status: 422 });
    await setLimit(300_000);
    expect(await refused(admin, id, yes(400_000))).toMatchObject({ status: 422 });
    expect(await approve(id, 300_000)).toMatchObject({ status: "approved", payable: 300_000 });
  });

  test("إذا نزل السقف قبل الصرف يوقّع التاجر على المبلغ الجديد", async () => {
    await open();
    const { id } = await ask(400_000);
    await approve(id, 400_000);
    await w.owner.query(
      `update shipments set status = 'cancelled' where id in
        (select id from shipments where merchant_id = $1 and status = 'at_warehouse' limit 70)`,
      [shop],
    );
    await putInBox(w, accountant.id, w.basra.id, 1_000_000);
    const pay = (amount: number) => ({ step: "pay", amount, ...PAPER });
    expect(await refused(cashier, id, pay(400_000))).toEqual({ status: 409, code: "changed" });
    expect(await step(cashier, id, pay(300_000))).toMatchObject({
      status: "open",
      remaining: 300_000,
    });
    expect(await refused(cashier, id, pay(300_000))).toMatchObject({ status: 403 });
    expect(await failures()).toEqual([]);
  });

  test("ما لم يُصرف في موعده يسقط، ومن طلب يسحب طلبه", async () => {
    await open();
    const { id } = await ask(100_000);
    await approve(id, 100_000);
    await w.owner.query("update advances set pay_by = now() - interval '1 minute'");
    await minute();
    expect((await advance(id)).status).toBe("lapsed");
    const second = await ask(100_000);
    expect(await step(manager, second.id, { step: "reject", note: "غيّر رأيه" })).toMatchObject({
      status: "rejected",
      decidedByName: null,
    });
  });

  test("فرع آخر لا يراها ولا يعمل عليها", async () => {
    await open();
    const { id } = await ask(100_000);
    const { mosulManager } = w.cookies;
    expect((await w.call(mosulManager, "GET", `/api/advances/${id}`)).statusCode).toBe(404);
    expect((await w.call(mosulManager, "GET", `/api/merchants/${shop}/advance`)).statusCode).toBe(
      404,
    );
    expect(await refused(mosulManager, id, { step: "reject", note: "لا نعرفه" })).toMatchObject({
      status: 404,
    });
    expect(
      (await w.call(mosulManager, "GET", "/api/advances?view=requested")).json(),
    ).toMatchObject({ items: [] });
    expect((await w.call(w.cookies.courier, "GET", `/api/advances/${id}`)).statusCode).toBe(403);
  });
});

describe("التسديد", () => {
  test("من شحناته حتى تنتهي، والباقي منها له", async () => {
    await history(240);
    await moving(40);
    await deliver(20);
    const id = await lend();
    await bringCash(20);
    expect(await now(id)).toEqual({ left: 370_000, available: 270_000 });
    await deliver(30);
    await bringCash(30);
    expect(await now(id)).toEqual({ left: 0, available: 1_250_000 });
    expect((await advance(id)).status).toBe("repaid");
    expect(await failures()).toEqual([]);
  });

  test("إذا رجعت شحناته صار يُخصم كل شيء", async () => {
    await history(240);
    await moving(40);
    await deliver(20);
    const id = await lend();
    await bringCash(20);
    await w.owner.query(
      "update shipments set status = 'returned' where merchant_id = $1 and status = 'at_warehouse'",
      [shop],
    );
    await nextDay();
    expect(await advance(id)).toMatchObject({ fullReason: "shrunk", remaining: 370_000 });
    await deliver(10);
    await bringCash(10);
    expect(await now(id)).toEqual({ left: 0, available: 350_000 });
  });

  test("رجوع شحنة واحدة ضمن الهامش", async () => {
    await history(240);
    await moving(40);
    await deliver(20);
    const id = await lend();
    await w.owner.query(
      `update shipments set status = 'returned' where id =
        (select id from shipments where merchant_id = $1 and status = 'at_warehouse' limit 1)`,
      [shop],
    );
    expect(await ceiling()).toBe(990_000);
    await nextDay();
    expect((await advance(id)).fullReason).toBeNull();
  });

  describe("وله سلفة 400,000", () => {
    let id: number;
    beforeEach(async () => {
      await history(240);
      await moving(40);
    });

    test("ما عليه يُخصم أولاً، ثم نصيب السلفة", async () => {
      // تسليم دُفع عنه ثم أُلغي يجعله مديناً بـ 45,000
      const [number = ""] = await deliver(1);
      await bringCash(1);
      await payAll();
      id = await lend(400_000);
      await w.mustAct(manager, number, "cancel_delivery", { note: "أعادها الزبون" });
      await deliver(2);
      await bringCash(2);
      expect(await now(id)).toEqual({ left: 368_500, available: 13_500 });
      expect(await failures()).toEqual([]);
    });

    test("ما كان جاهزاً قبل الصرف يبقى له، والدفعة تأخذ الشحنة ونصيب السلفة معاً", async () => {
      await deliver(1);
      await bringCash(1);
      id = await lend(400_000);
      await minute();
      expect(await now(id)).toEqual({ left: 400_000, available: 45_000 });
      await deliver(4);
      await bringCash(4);
      // من كل شحنة 31,500 للسلفة و13,500 له
      expect(await now(id)).toEqual({ left: 274_000, available: 99_000 });
      const payout = await posted<PayoutDetail>(cashier, "payouts", {
        merchantId: shop,
        amount: 60_000,
        method: "at_branch",
      });
      expect(payout.amount).toBe(58_500);
      expect(await failures()).toEqual([]);
    });

    test("لا تخرج دفعة قبل أن يُخصم منها، ولو لم تمر الدقيقة", async () => {
      id = await lend(400_000);
      await deliver(2);
      expect((await w.closeDay(courier)).statusCode).toBe(200);
      await posted(cashier, `couriers/${courier.id}/cash-counts`, { notes: notesOf(96_000) });
      const { amount } = await posted<PayoutDetail>(cashier, "payouts", {
        merchantId: shop,
        amount: null,
        method: "at_branch",
      });
      expect(amount).toBe(27_000);
    });

    test("تغيّر الباقي قبل أن يضغط: يُرفض، ويجد الباقي الجديد محفوظاً", async () => {
      id = await lend(400_000);
      await deliver(2);
      expect((await w.closeDay(courier)).statusCode).toBe(200);
      await posted(cashier, `couriers/${courier.id}/cash-counts`, { notes: notesOf(96_000) });
      const cash = { step: "repay", amount: 100_000, remaining: 400_000 };
      expect(await refused(cashier, id, cash)).toEqual({ status: 409, code: "changed" });
      const { remaining } = await advance(id);
      expect(remaining).toBeLessThan(400_000);
      expect(await step(cashier, id, { ...cash, remaining })).toMatchObject({
        remaining: remaining - 100_000,
      });
      expect(await failures()).toEqual([]);
    });

    test("قضية على شحنة توقف حقها وما أخذته السلفة منه معاً", async () => {
      id = await lend(400_000);
      const [number = ""] = await deliver(1);
      await bringCash(1);
      expect(await available()).toBe(13_500);
      await w.must(admin, "POST", "/api/cases", {
        kind: "denied_delivery",
        number,
        courierId: null,
        merchantId: null,
        branchId: w.basra.id,
        heldById: null,
        value: 0,
        note: "يقول الزبون لم تصل",
      });
      expect(await available()).toBe(0);
      expect((await advance(id)).remaining).toBe(368_500);
    });

    test("يسدد نقداً ومن ماله الجاهز، ولا يُسجل مرتين", async () => {
      await deliver(1);
      await bringCash(1);
      id = await lend(400_000);
      const cash = { step: "repay", amount: 100_000, remaining: 400_000 };
      expect(await step(cashier, id, cash)).toMatchObject({ remaining: 300_000 });
      expect(await refused(cashier, id, cash)).toEqual({ status: 409, code: "changed" });
      const ready = { step: "repay_ready", amount: 45_000, remaining: 300_000 };
      expect(await refused(cashier, id, { ...ready, amount: 46_000 })).toMatchObject({
        status: 422,
      });
      expect(await step(cashier, id, ready)).toMatchObject({ remaining: 255_000 });
      expect(await available()).toBe(0);
      expect(await failures()).toEqual([]);
    });

    test("ضغطتان معاً: تُصرف مرة واحدة، ويُسجل تسديدها مرة واحدة", async () => {
      await open();
      ({ id } = await ask(400_000));
      await approve(id, 400_000);
      await putInBox(w, accountant.id, w.basra.id, 10_000_000);
      const twice = async (body: object) => {
        const sent = [1, 2].map(() => post(cashier, `advances/${id}/steps`, body));
        return (await Promise.all(sent)).map(({ statusCode }) => statusCode).sort();
      };
      expect(await twice({ step: "pay", amount: 400_000, ...PAPER })).toEqual([200, 403]);
      const cash = { step: "repay", amount: 100_000, remaining: 400_000 };
      expect(await twice(cash)).toEqual([200, 409]);
      expect((await advance(id)).remaining).toBe(300_000);
      expect(await balances(w)).toMatchObject({ cash_box: 9_700_000, merchant_advance: 300_000 });
      expect(await failures()).toEqual([]);
    });

    test("بعد شهر تُفتح قضية، والشطب للإدارة وحدها ويغلقها", async () => {
      id = await lend(400_000);
      await nextDay(31);
      const late = await advance(id);
      expect(late).toMatchObject({ fullReason: "late", caseId: expect.any(Number) });
      const off = { step: "write_off", remaining: 400_000, note: "أغلق متجره وسافر" };
      expect(await refused(manager, id, off)).toMatchObject({ status: 403 });
      expect(await step(admin, id, off)).toMatchObject({ status: "written_off", remaining: 0 });
      const { rows } = await w.owner.query("select outcome from cases where id = $1", [
        late.caseId,
      ]);
      expect(rows).toEqual([{ outcome: "company_bears" }]);
      expect(await failures()).toEqual([]);
    });

    test("من الإدارة وصرفها وهو يغطي محاسب الفرع: لا يشطبها، ولا يشطبها من طلبها", async () => {
      const director = await w.addPerson("hq_admin", "company");
      const cookie = await w.signIn(director);
      await open();
      const asked = await ask(400_000, admin2);
      const yes = { step: "approve", amount: 400_000, note: null };
      expect(await refused(admin2, asked.id, yes)).toMatchObject({ status: 403 });
      await approve(asked.id, 400_000);
      const [cover] = await w.must<Cover[]>(admin, "POST", "/api/covers", {
        ...{ userId: director.id, role: "accountant", branchIds: [w.basra.id] },
        ...{ startsOn: inDays(0), endsOn: inDays(1), reason: "إجازة" },
      });
      await putInBox(w, director.id, w.basra.id, 1_000_000);
      await w.must(cookie, "PUT", "/api/auth/work", { coverId: cover?.id });
      await step(cookie, asked.id, { step: "pay", amount: 400_000, ...PAPER });
      await w.must(cookie, "PUT", "/api/auth/work", { coverId: null });
      const off = { step: "write_off", remaining: 400_000, note: "أغلق متجره وسافر" };
      expect(await refused(cookie, asked.id, off)).toMatchObject({ status: 403 });
      expect(await refused(admin2, asked.id, off)).toMatchObject({ status: 403 });
    });

    test("إيقاف حسابه يسدد من كل ماله الجاهز", async () => {
      await deliver(2);
      await bringCash(2);
      id = await lend(400_000);
      await w.must(admin, "PATCH", `/api/merchants/${shop}`, {
        isActive: false,
        stopReason: "أغلق متجره",
      });
      expect(await now(id)).toEqual({ left: 310_000, available: 0 });
      expect((await advance(id)).fullReason).toBe("merchant_stopped");
    });
  });
});
