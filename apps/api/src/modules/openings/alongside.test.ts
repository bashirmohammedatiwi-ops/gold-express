/** نقل فرع يعمل على الجديد منذ مدة: نقده القديم في درج وحده، والرجوع عنه لا يوقفه عمله الجديد */
import { randomUUID } from "node:crypto";
import { newSystemOnly, notesOf, type OldCash, type Overview } from "@dahab/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { putInBox } from "../../../test/money.ts";
import { createNight, LINE, type Night, SHOPS } from "../../../test/opening-night.ts";
import { checkLedger } from "../ledger-checks/nightly.ts";

let n: Night;
beforeAll(async () => {
  n = await createNight();
  // حسابات تجاره، ثم تُحذف الدفعة وتبدأ كل تجربة بدفعتها
  const id = await n.start();
  await n.upload(id, "merchants", SHOPS);
  await n.b.must(n.cookies.manager, "POST", `/api/openings/${id}/merchants`);
  await n.b.must(n.b.cookies.admin, "DELETE", `/api/openings/${id}`);
});
afterAll(() => n.b.close());
beforeEach(() => n.startOver("alongside"));

const failures = async () =>
  (await n.b.db.asSystem((tx) => checkLedger(tx, "2026-12-26"))).filter((r) => r.failures > 0);
const one = async (sql: string, values: unknown[] = []) =>
  (await n.b.owner.query(sql, values)).rows[0];
const stage = async () =>
  (await one("select stage from branches where id = $1", [n.branchId])).stage;
const cancel = async (id: number) => {
  const url = `/api/openings/${id}/cancel`;
  const res = await n.b.call(n.cookies.approver, "POST", url, { reason: "أرقام خطأ" });
  return [res.statusCode, res.json().message ?? null];
};
const dueOf = async (old: string) => {
  const { sum } = await one(
    "select coalesce(sum(amount), 0)::int as sum from merchant_dues where merchant_id = $1 and void_at is null",
    [await n.merchantAt(old)],
  );
  return sum;
};
/** شحنة جديدة لتاجر الفرع، سلّمها مندوبه اليوم */
const deliverNew = async (codAmount: number, courier = n.people.courier) => {
  const { number } = await n.b.must<{ number: string }>(n.cookies.store, "POST", "/api/shipments", {
    ...{ requestId: randomUUID(), merchantId: await n.merchantAt("101"), storeId: null },
    ...{ reference: null, recipientName: "أم حسين", recipientPhone: "07701234567" },
    ...{ recipientPhone2: null, governorate: "basra", areaId: n.b.areas.ashar },
    ...{ address: "قرب الجسر", codAmount, declaredValue: null, pieces: 1, description: null },
    ...{ notes: null, allowOpen: false },
  });
  await n.b.owner.query(
    `update shipments set status = 'out_for_delivery', listed_at = now(), holder_type = 'courier', holder_user_id = $1,
       current_branch_id = $2 where number = $3`,
    [courier.id, n.branchId, number],
  );
  await n.b.mustAct(n.cookies.courier, number, "deliver", { collected: codAmount });
  return number;
};
const drawers = (by: string) => n.b.must<OldCash[]>(by, "GET", "/api/old-cash");
const merge = async (by: string) =>
  (await n.b.call(by, "POST", `/api/old-cash/${n.people.accountant.id}/merge`)).statusCode;
/** إقفال ليوم الفرع، منذ أيام أو بعد النقل */
const closeBranchDay = (daysAgo: number) =>
  n.b.owner.query(
    `insert into branch_closings (branch_id, day, closed_at, closed_by, closed_by_name, last_entry_id,
       sums, absent)
     values ($1, current_date - $3::int, now() - $3 * interval '1 day', $2, 'المدير', 0, '{}', 0)`,
    [n.branchId, n.people.manager.id, daysAgo],
  );
/** حركة نقد كما يكتبها قسمها، بلا إعادة خطواته */
const post = (kind: string, lines: object[]) =>
  n.b.owner.query(
    "select post_entry($1, clock_timestamp(), $2, null, null, null, 'اختبار', null, $3::jsonb)",
    [kind, n.branchId, JSON.stringify(lines)],
  );

describe("يعمل بالنظامين", () => {
  test("كل عدّ يُسأل معه: هل عُدّ نقد القديم، وأمام من", async () => {
    const { courier, accountant } = n.people;
    await deliverNew(205_000);
    const notes = notesOf(205_000);
    const count = async (url: string, body: object) => {
      const res = await n.b.call(n.cookies.accountant, "POST", url, body);
      const { fields, counts } = res.json();
      return fields ?? counts?.at(-1).oldSystem;
    };
    const closing = `/api/couriers/${courier.id}/cash-counts`;
    expect(await count(closing, { notes })).toHaveProperty("oldSystem");
    const alone = { isCounted: true, witnessName: "" };
    expect(await count(closing, { notes, oldSystem: alone })).toHaveProperty([
      "oldSystem.witnessName",
    ]);
    const before = { isCounted: true, witnessName: "أحمد كاظم" };
    expect(await count(closing, { notes, oldSystem: before })).toEqual(before);

    await putInBox(n.b, accountant.id, n.branchId, 50_000);
    const box = { notes: notesOf(50_000) };
    expect(await count("/api/box-checks", box)).toHaveProperty("oldSystem");
    // من لم يعدّه لا يكتب شاهداً عليه
    const without = { isCounted: false, witnessName: "أحمد كاظم" };
    expect(await count("/api/box-checks", { ...box, oldSystem: without })).toEqual({
      isCounted: false,
      witnessName: null,
    });
    await n.b.owner.query("update branches set stage = 'working' where id = $1", [n.branchId]);
    expect(await count("/api/box-checks", box)).toBeNull();
  });

  test("نقده القديم في درج وحده، وعمله الجديد لا يمنع الرجوع", async () => {
    await deliverNew(205_000);
    const { id: user } = n.people.accountant;
    await putInBox(n.b, user, n.branchId, 300_000);
    const line = { ...LINE, oldNumber: "P-2", cash: 305_000, net: 300_000 };
    const id = await n.open({ dues: [line], box: { counted: 1_010_000, booked: 1_000_000 } });
    expect(await stage()).toBe("working");
    expect(await n.ledgerOf("cash_box", { user })).toBe(300_000);
    expect(await n.ledgerOf("old_cash", { user })).toBe(1_010_000);

    await deliverNew(45_000);
    expect(await dueOf("101")).toBe(540_000);
    expect(await cancel(id)).toEqual([200, null]);
    expect(await dueOf("101")).toBe(240_000);
    expect(await n.ledgerOf("old_cash", { user })).toBe(0);
    expect(await n.ledgerOf("cash_box", { user })).toBe(300_000);
    expect(await stage()).toBe("alongside");
    expect(await failures()).toEqual([]);
  });

  test("يُضم بعد أول إقفال ليوم الفرع، وعندها لا رجوع", async () => {
    const { id: user } = n.people.accountant;
    await closeBranchDay(1);
    const id = await n.open({ box: { counted: 1_000_000, booked: 1_000_000 } });
    expect(await drawers(n.cookies.accountant)).toEqual([
      { ownerId: user, ownerName: expect.any(String), canMerge: false },
    ]);
    expect(await merge(n.cookies.accountant)).toBe(409);
    await closeBranchDay(0);
    expect(await cancel(id)).toEqual([409, expect.stringContaining("انتهى يوم الفرع")]);

    // درج غيره لا يراه إلا من يعتمد الإقفال، ولا يراه فرع آخر
    expect(await drawers(n.cookies.approver)).toHaveLength(1);
    expect(await merge(n.b.cookies.witness)).toBe(404);
    expect(await merge(n.b.cookies.manager)).toBe(404);
    const both = await Promise.all([merge(n.cookies.accountant), merge(n.cookies.manager)]);
    expect(both.toSorted()).toEqual([200, 404]);
    expect(await n.ledgerOf("cash_box", { user })).toBe(1_000_000);
    expect(await n.ledgerOf("old_cash", { user })).toBe(0);
    expect(await drawers(n.cookies.manager)).toEqual([]);
    expect(await failures()).toEqual([]);
  });

  test("لا يترك القديم بضغطة، ومن لم يبقَ له فيه شيء يتركه بدفعة كلها أصفار", async () => {
    const change = async () => {
      const path = `/api/branches/${n.branchId}`;
      const res = await n.b.call(n.b.cookies.admin, "PATCH", path, { stage: "working" });
      return [res.statusCode, res.body];
    };
    await deliverNew(45_000);
    expect(await change()).toEqual([422, expect.stringContaining("بدفعة نقل")]);
    const id = await n.start();
    expect(await change()).toEqual([422, expect.stringContaining("دفعة نقل لم تنتهِ")]);
    await n.b.must(n.b.cookies.admin, "DELETE", `/api/openings/${id}`);

    await n.open({ dues: [] });
    expect(await stage()).toBe("working");
    expect(await dueOf("101")).toBe(40_000);
    expect(await failures()).toEqual([]);
  });
});

describe("ما دخل بالدفعة ثم تغيّر يمنع الرجوع", () => {
  const refused = (why: string) => [409, expect.stringContaining(why)];

  test("طلب التاجر ماله", async () => {
    const id = await n.open({});
    await n.b.owner.query("update merchant_dues set waits_for = null");
    await n.b.must(n.cookies.accountant, "POST", "/api/payouts", {
      ...{ merchantId: await n.merchantAt("101"), amount: null, method: "at_branch" },
    });
    expect(await cancel(id)).toEqual(refused("تاجر"));
  });

  test("مندوب له عمولة وحدها قبضها في إقفاله", async () => {
    const id = await n.prepare({});
    const { id: user } = n.people.courier;
    const booked = { booked: 0, commission: 25_000, isCourier: true };
    await n.step("office", id, `counts/${user}/booked`, booked, "PUT");
    await n.agree(id, { merchants: 200_000, held: 225_000 });
    await n.sign(id);
    await n.approve(id);
    // تسليم جديد يزيد عمولته، ولا يمس القديمة
    await deliverNew(45_000);
    await post("courier_closing", [
      { kind: "courier_cash", user_id: user, amount: -45_000 },
      { kind: "cash_box", branch_id: n.branchId, user_id: n.people.accountant.id, amount: 45_000 },
    ]);
    expect(await cancel(id)).toEqual(refused("مندوب"));
  });

  /** عمولة قديمة 25,000، ثم سلّم جديدة وأُقفل يومه */
  const owedCommission = async () => {
    const id = await n.prepare({});
    const { id: user } = n.people.courier;
    const booked = { booked: 0, commission: 25_000, isCourier: true };
    await n.step("office", id, `counts/${user}/booked`, booked, "PUT");
    await n.agree(id, { merchants: 200_000, held: 225_000 });
    await n.sign(id);
    await n.approve(id);
    await deliverNew(45_000);
    await n.b.owner.query("update courier_days set closed_at = now() where courier_id = $1", [
      user,
    ]);
    const count = (cash: number) =>
      n.b.call(n.cookies.accountant, "POST", `/api/couriers/${user}/cash-counts`, {
        notes: notesOf(cash),
      });
    const commission = () => n.ledgerOf("courier_commission", { user });
    return { id, count, commission };
  };

  test("نقد مندوبها يُعدّ الآن وفيه عمولته القديمة", async () => {
    const { id, count, commission } = await owedCommission();
    const res = await count(1_000);
    expect([res.statusCode, res.json().closedAt]).toEqual([200, null]);
    expect(await cancel(id)).toEqual(refused("يُعدّ الآن نقد مندوب"));
    await n.b.must(n.cookies.courier, "POST", `/api/cash-closings/${res.json().id}/answer`, {
      answer: "agreed",
    });
    expect(await commission()).toBe(0);
    expect(await failures()).toEqual([]);
  });

  test("إقفال مندوبها وإلغاؤها في اللحظة نفسها: لا يأخذ عمولة أُلغيت", async () => {
    const { id, count, commission } = await owedCommission();
    const owed = await commission();
    const [counted, [status]] = await Promise.all([count(45_000 + owed), cancel(id)]);
    // سبقه الإلغاء فعاد الفرع يعمل بالنظامين، فيُسأل عن نقد القديم قبل أن يُحفظ عدّه
    expect(counted.statusCode).toBe(status === 200 && counted.json().fields?.oldSystem ? 422 : 200);
    if (status === 200) expect(await commission()).toBe(owed + 25_000);
    else expect(await commission()).toBe(0);
    expect(await failures()).toEqual([]);
  });

  test("بلّغ التاجر أن شحنة منها تالفة", async () => {
    const id = await n.open({ shipments: [{ oldNumber: "C-10", merchant: "101" }] });
    await n.b.owner.query(
      `insert into cases (kind, branch_id, shipment_id, merchant_id, value, note)
       select 'damaged', $1, id, merchant_id, 50000, 'وصلت مكسورة' from shipments where old_number = 'C-10'`,
      [n.branchId],
    );
    expect(await cancel(id)).toEqual(refused("فُتحت قضية على شحنة"));
  });

  test("موظف سدد من دين دخل بالدفعة", async () => {
    const id = await n.prepare({});
    const { id: userId } = n.people.absent;
    const debt = { userId, amount: 120_000, instalment: 20_000, reason: "سلفة", paper: "44" };
    await n.step("office", id, "debts", debt);
    await n.agree(id, { merchants: 200_000, held: 200_000 });
    await n.sign(id);
    await n.approve(id);
    await post("charge_paid", [
      { kind: "cash_box", branch_id: n.branchId, user_id: n.people.accountant.id, amount: 20_000 },
      { kind: "employee_debt", user_id: userId, amount: -20_000 },
    ]);
    expect(await cancel(id)).toEqual(refused("دين موظف"));
  });

  test("عُمل على قضية نقص فتحتها الدفعة", async () => {
    const id = await n.open({ box: { counted: 980_000, booked: 1_000_000 } });
    await n.b.owner.query(
      `insert into case_events (case_id, kind, actor_id, actor_name)
       select id, 'charge', $2, 'المدير' from cases where opening_id = $1`,
      [id, n.people.manager.id],
    );
    expect(await cancel(id)).toEqual(refused("قضية"));
  });

  test("سُلّمت شحنة منها وأُلغي النقل في اللحظة نفسها: ينجح واحد", async () => {
    const id = await n.open({
      shipments: [{ oldNumber: "C-9", merchant: "101" }],
      isCarried: true,
    });
    const { number } = await one("select number from shipments where old_number = 'C-9'");
    const [delivered, [status]] = await Promise.all([
      n.b.act(n.cookies.courier, number, "deliver"),
      cancel(id),
    ]);
    expect([delivered.statusCode === 200, status === 200].filter(Boolean)).toHaveLength(1);
    expect(await stage()).toBe(status === 200 ? "alongside" : "working");
    expect(await failures()).toEqual([]);
  });
});

test("الرئيسية تقول إن أرقامها للنظام الجديد وحده ما دام في فرع نظامان", async () => {
  const { twoSystems } = await n.b.must<Overview>(n.b.cookies.admin, "GET", "/api/overview");
  expect(twoSystems.count).toBe(1);
  expect(newSystemOnly(twoSystems)).toContain(twoSystems.first[0]?.name);
  expect(newSystemOnly({ count: 0, first: [] })).toBeNull();
});
