import { randomUUID } from "node:crypto";
import type {
  FollowUp,
  MemberMe,
  MerchantRules,
  OwnAmountAsk,
  OwnShipment,
  ShipmentAmounts,
} from "@dahab/shared";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import { createMerchantApp, type Device } from "../../../test/merchant-app.ts";
import type { Member } from "../../lib/member.ts";

let b: BranchWork;
let app: ReturnType<typeof createMerchantApp>;
let owner: Device;
let manager: Device;
let second: Device;
let service: Device;
let support: string;
const OWNER = "07801111111";

beforeAll(async () => {
  b = await createBranchWork();
  await b.owner.query(
    `insert into work_rules (branch_id, rules) values (null, '{"opensAt": 0, "closesAt": 24}')`,
  );
  app = createMerchantApp(b);
  owner = await app.join(OWNER);
  const hire = async (job: string, phone: string, fullName = job) => {
    await owner.must("POST", "owner-code");
    const person = { fullName, phone, job, storeIds: [], onlyOwn: false, code: app.codeOf(OWNER) };
    await owner.must("POST", "team", person);
    return app.join(phone);
  };
  manager = await hire("store_manager", "07824000001", "حيدر");
  second = await hire("store_manager", "07824000002", "نور");
  service = await hire("customer_service", "07824000003");
  support = await b.signIn(await b.addPerson("support", "branch", { branchId: b.basra.id }));
});
afterAll(async () => {
  vi.restoreAllMocks();
  await b.close();
});
beforeEach(async () => {
  // حدود اليوم لكل اختبار وحده
  await b.owner.query(`update amount_requests set answered_at = answered_at - interval '1 day'`);
});

/** مع المندوب، ويومه بدأ */
const atDoor = async (over: object = {}): Promise<string> => {
  const number = await b.stored(over);
  await b.goOut(b.people.courier, number);
  await b.accept(b.people.courier);
  return number;
};
const send = (by: string, number: string, amount: number, over: object = {}) =>
  b.call(by, "POST", `/api/shipments/${number}/amounts`, {
    ...{ requestId: randomUUID(), amount, reason: "agreed_less", note: null },
    ...over,
  });
const request = async (...args: Parameters<typeof send>): Promise<number> => {
  const res = await send(...args);
  if (res.statusCode !== 200) throw new Error(res.body);
  const [last] = (await ours(args[1])).items;
  return last?.id ?? 0;
};
const ours = (number: string, by = support) =>
  b.must<ShipmentAmounts>(by, "GET", `/api/shipments/${number}/amounts`);
const waitingFor = async (who: Device, number: string) =>
  (await who.must<OwnAmountAsk[]>("GET", "amounts")).find((ask) => ask.number === number);
const read = (number: string, by = owner) => by.must<OwnShipment>("GET", `shipments/${number}`);
const answer = (by: Device, id: number, what: string) =>
  by.call("POST", `amounts/${id}/answer`, { answer: what });
const own = (by: Device, number: string, amount: number) =>
  by.call("POST", `shipments/${number}/amount`, { requestId: randomUUID(), amount });
const minutesPass = async (id: number, minutes: number) => {
  await b.owner.query(
    `update amount_requests set owner_from = owner_from - $2 * interval '1 minute',
       due_at = due_at - $2 * interval '1 minute' where id = $1`,
    [id, minutes],
  );
  await b.app.background.runNow("amount_deadlines");
};
const setRules = (rules: Partial<MerchantRules>) =>
  owner.must("PUT", "rules", { allowOpen: false, allowPartial: true, minPercent: null, ...rules });

describe("المندوب عند الزبون ويطلب مبلغاً أقل", () => {
  test("يوافق من له الصلاحية، فيتغير المبلغ ويسلّم به المندوب بلا سؤال آخر", async () => {
    const number = await atDoor();
    const id = await request(b.cookies.courier, number, 45_000);
    expect(await waitingFor(manager, number)).toMatchObject({
      ...{ before: 50_000, after: 45_000, net: 40_000, overLimit: null },
      text: expect.stringContaining("عند الزبون الآن، السعر المتفق أقل"),
    });
    expect((await read(number, manager)).need).toBe("amount");
    const res = await answer(manager, id, "approve");
    expect(res.json()).toMatchObject({
      ...{ codAmount: 45_000, net: 40_000, need: null },
      amount: { text: "كان 50,000 د.ع، ووافق عليه حيدر", ask: null },
    });
    expect(res.json().steps.at(-1)).toMatchObject({ title: "صار مبلغها 45,000 د.ع", by: "حيدر" });
    expect((await ours(number)).items[0]).toMatchObject({ status: "approved", way: "app" });
    await b.mustAct(b.cookies.courier, number, "deliver");
  });

  test("رُفض: يبقى المبلغ، ويسلّم به إذا دفعه الزبون", async () => {
    const number = await atDoor();
    const id = await request(b.cookies.courier, number, 45_000);
    expect((await answer(manager, id, "refuse")).statusCode).toBe(200);
    expect((await b.get(number)).codAmount).toBe(50_000);
    await b.mustAct(b.cookies.courier, number, "deliver");
  });

  test("سُلّمت بالمبلغ القديم قبل الرد، فلا يُوافق عليه بعدها", async () => {
    const number = await atDoor();
    const id = await request(b.cookies.courier, number, 45_000);
    await b.mustAct(b.cookies.courier, number, "deliver");
    expect((await answer(manager, id, "approve")).json().message).toBe("انتهت الشحنة قبل الرد");
    expect(await waitingFor(manager, number)).toBeUndefined();
  });

  test("صاحب الحساب يصله بعد 5 دقائق، وبعد 15 تنتهي ولا يتغير شيء", async () => {
    const number = await atDoor();
    const id = await request(b.cookies.courier, number, 45_000);
    expect(await waitingFor(owner, number)).toBeUndefined();
    await minutesPass(id, 5);
    expect(await waitingFor(owner, number)).toBeDefined();
    expect(await waitingFor(manager, number)).toBeDefined();
    await minutesPass(id, 10);
    expect(await waitingFor(owner, number)).toBeUndefined();
    expect((await answer(owner, id, "approve")).statusCode).toBe(409);
    expect((await ours(number)).items[0]?.status).toBe("expired");
    expect(await read(number)).toMatchObject({ codAmount: 50_000, amount: { tone: "bad" } });
  });

  test("لا أحد غيره يوافق في حده، فيصله فوراً", async () => {
    const number = await atDoor();
    await request(b.cookies.courier, number, 30_000);
    expect(await waitingFor(owner, number)).toMatchObject({ after: 30_000, overLimit: null });
    expect(await waitingFor(manager, number)).toBeUndefined();
  });

  test("المتابعة تتصل بالتاجر إذا تأخر رده، وتنتهي مهمتها برده", async () => {
    const number = await atDoor();
    const id = await request(b.cookies.courier, number, 45_000);
    const task = async () =>
      (await b.must<{ items: FollowUp[] }>(support, "GET", "/api/follow-ups")).items.find(
        (one) => one.number === number,
      );
    const opened = await task();
    expect(opened).toMatchObject({ kind: "courier_waiting", party: "merchant" });
    expect(new Date(opened?.nextAt ?? 0).getTime()).toBeGreaterThan(Date.now() + 4 * 60_000);
    await answer(manager, id, "refuse");
    expect(await task()).toBeUndefined();
  });

  test("لا يُطلب أكثر من مبلغها، ولا ممن ليست بيده، ولا قبل استلامها", async () => {
    const number = await atDoor();
    expect((await send(b.cookies.courier, number, 60_000)).statusCode).toBe(422);
    expect((await send(b.cookies.courier, number, 45_100)).statusCode).toBe(422);
    expect((await send(b.cookies.courier2, number, 45_000)).statusCode).toBeGreaterThan(402);
    expect((await send(b.cookies.store, number, 45_000)).statusCode).toBe(403);
    const early = await b.create();
    expect((await send(b.cookies.admin, early, 45_000)).statusCode).toBe(409);
  });

  test("إذا أُرسل الطلب مرتين يُسجل مرة، والثاني من غيره ينتظر جواب الأول", async () => {
    const number = await atDoor();
    const same = { requestId: randomUUID() };
    await request(b.cookies.courier, number, 45_000, same);
    await request(b.cookies.courier, number, 45_000, same);
    expect((await ours(number)).items).toHaveLength(1);
    expect((await send(support, number, 40_000)).json().message).toContain("ننتظر رد التاجر");
    await request(b.cookies.courier, number, 46_000);
    expect((await ours(number)).items.map(({ status }) => status)).toEqual(["waiting", "replaced"]);
  });

  test("لا نطلب من التاجر أكثر من خمس مرات في الشحنة", async () => {
    const number = await b.stored();
    for (let amount = 41_000; amount <= 45_000; amount += 1000) {
      await request(support, number, amount);
    }
    const sixth = await send(b.cookies.admin, number, 46_000);
    expect(sixth.json().code).toBe("amount_waiting");
    expect((await send(support, number, 46_000)).json().code).toBe("asked_too_often");
    expect((await own(owner, number, 46_000)).json().codAmount).toBe(46_000);
  });

  test("انتهت مهلة الأول قبل دقيقة: يظهر منتهياً، ويطلب غيره", async () => {
    const number = await b.stored();
    const id = await request(b.cookies.admin, number, 45_000);
    await b.owner.query("update amount_requests set due_at = now() where id = $1", [id]);
    expect((await ours(number)).items[0]?.status).toBe("expired");
    await request(support, number, 45_000);
    expect((await ours(number)).items.map(({ status }) => status)).toEqual(["waiting", "expired"]);
  });

  test("بعد التسليم لا يرى المبلغ من يشهد على عدّ النقد", async () => {
    const number = await atDoor();
    const id = await request(b.cookies.courier, number, 45_000);
    await answer(manager, id, "approve");
    await b.mustAct(b.cookies.courier, number, "deliver");
    const seen = await b.call(b.cookies.manager, "GET", `/api/shipments/${number}/amounts`);
    expect(seen.json()).toMatchObject({ items: [{ before: null, after: null }], asks: null });
    expect(seen.body).not.toMatch(/45.?000|50.?000/);
  });
});

describe("حدود الموظف", () => {
  test("الحالة 3: خفّض 6,000 ثم 5,000 للشحنة نفسها، فيذهب الثاني إلى صاحب الحساب", async () => {
    const number = await atDoor();
    await answer(manager, await request(b.cookies.courier, number, 44_000), "approve");
    // تكفي 1,000 حد الموظفين، فيصلهم
    const id = await request(b.cookies.courier, number, 43_000);
    await b.owner.query(`update amount_requests set after = 39000 where id = $1`, [id]);
    expect(await waitingFor(manager, number)).toMatchObject({
      overLimit: "مع التخفيض السابق يصير 11,000، وحدك 10,000",
    });
    expect((await answer(manager, id, "approve")).json()).toMatchObject({ code: "over_limit" });
    expect((await answer(manager, id, "to_owner")).statusCode).toBe(200);
    expect(await waitingFor(manager, number)).toBeUndefined();
    expect((await answer(second, id, "approve")).json()).toMatchObject({ code: "at_owner" });
    expect(await waitingFor(owner, number)).toBeDefined();
    expect((await answer(owner, id, "approve")).json()).toMatchObject({ codAmount: 39_000 });
  });

  test("الحالة 6: وافق موظفان في الثانية نفسها، فيُسجل الأول ويرى الثاني من سبقه", async () => {
    const number = await atDoor();
    const id = await request(b.cookies.courier, number, 45_000);
    const both = await Promise.all([answer(manager, id, "approve"), answer(second, id, "approve")]);
    expect(both.map(({ statusCode }) => statusCode).sort()).toEqual([200, 409]);
    const [first] = (await ours(number)).items;
    const late = both.find(({ statusCode }) => statusCode === 409);
    expect(late?.json().message).toBe(`سبقك ${first?.answeredByName}، ووافق على 45,000 د.ع`);
  });

  test("الحالة 12: خفّض 10,000 على كل واحدة من 11 شحنة، فتمر عشر وتذهب الأخيرة إلى صاحب الحساب", async () => {
    const numbers: string[] = [];
    for (let i = 0; i < 11; i++) numbers.push(await b.stored());
    // معاً: الحد لا يُتجاوز بالتوازي
    await Promise.all(numbers.map((number) => own(manager, number, 40_000)));
    const amounts = await Promise.all(numbers.map(async (n) => (await b.get(n)).codAmount));
    expect(amounts.filter((amount) => amount === 40_000)).toHaveLength(10);
    const last = numbers[amounts.indexOf(50_000)] ?? "";
    expect((await read(last)).amount.ask).toMatchObject({ after: 40_000 });
  });
});

describe("التاجر يغيّر المبلغ بنفسه", () => {
  test("صاحب الحساب بلا حد، والمخزن يؤكد قبل خروجها", async () => {
    const number = await b.stored();
    expect((await own(owner, number, 20_000)).json()).toMatchObject({
      codAmount: 20_000,
      changes: [{ kind: "amount", before: "50000", after: "20000", mayWithdraw: false }],
    });
    expect((await b.goOut(b.people.courier, number)).ok).toBe(false);
  });

  test("الزيادة ليست تخفيضاً، فلا حد لها", async () => {
    const number = await b.stored();
    expect((await own(manager, number, 90_000)).json()).toMatchObject({ codAmount: 90_000 });
  });

  test("دفع الزبون للتاجر مباشرة: يصير صفراً وتبقى قيمة البضاعة للتعويض", async () => {
    const number = await b.stored();
    await own(owner, number, 0);
    expect(await read(number)).toMatchObject({ codAmount: 0, declaredValue: 50_000 });
  });

  test("من لا يوافق يطلب، ويصل طلبه من يوافق بلا مهلة", async () => {
    const number = await b.stored();
    const asked = await own(service, number, 45_000);
    expect(asked.json()).toMatchObject({
      codAmount: 50_000,
      amount: { text: "ينتظر الموافقة على 45,000 د.ع", tone: "waiting", ask: null },
    });
    const ask = await waitingFor(manager, number);
    expect(ask).toMatchObject({ dueAt: null, text: "يطلبه customer_service من فريقك" });
    expect((await answer(service, ask?.id ?? 0, "approve")).statusCode).toBe(403);
    await answer(manager, ask?.id ?? 0, "approve");
    expect((await b.get(number)).codAmount).toBe(45_000);
  });

  test("المندوب ينتظر عند الباب: لا يحل محل طلبه إلا مبلغ ممن يوافق وفي حده", async () => {
    const number = await atDoor();
    const id = await request(b.cookies.courier, number, 45_000);
    expect((await own(service, number, 90_000)).json().code).toBe("amount_waiting");
    expect((await own(manager, number, 30_000)).json().code).toBe("amount_waiting");
    expect((await ours(number)).items).toMatchObject([{ id, status: "waiting" }]);
    expect((await own(manager, number, 44_000)).json().codAmount).toBe(44_000);
    expect((await ours(number)).items[1]).toMatchObject({ id, status: "replaced" });
  });

  test("تقرر راجعها وطلب الموظف ينتظر، فلا يُوافق عليه", async () => {
    const number = await b.stored();
    await own(service, number, 45_000);
    await b.owner.query("update shipments set return_decided_at = now() where number = $1", [
      number,
    ]);
    const ask = await waitingFor(manager, number);
    const late = await answer(manager, ask?.id ?? 0, "approve");
    expect(late.json().code).toBe("change_not_allowed");
    expect((await b.get(number)).codAmount).toBe(50_000);
  });

  test("قبل استلامها يعدّلها من بياناتها، وبعد انتهائها لا تتغير", async () => {
    expect((await own(owner, await b.create(), 45_000)).json().code).toBe("edit_it");
    const number = await atDoor();
    await b.mustAct(b.cookies.courier, number, "deliver");
    expect((await own(owner, number, 45_000)).statusCode).toBe(409);
    expect((await read(number)).amount.mayAsk).toBe(false);
  });
});

describe("رمز على هاتف صاحب الحساب", () => {
  test("فيه الشحنة والمبلغ، ولا يصلح لمبلغ آخر، وتُنسب الموافقة لصاحب الحساب", async () => {
    const number = await b.stored();
    const id = await request(support, number, 30_000);
    const { tail } = await b.must<{ tail: string }>(support, "POST", `/api/amounts/${id}/code`);
    expect(tail).toBe(OWNER.slice(-2));
    expect(app.received.get(OWNER)).toContain(`${number}: يدفع 30,000 د.ع بدل 50,000 د.ع`);
    const code = app.codeOf(OWNER);
    const confirm = (which: number) =>
      b.call(support, "POST", `/api/amounts/${which}/confirm`, { code });
    const lower = await request(support, number, 25_000);
    expect((await confirm(lower)).statusCode).toBe(422);
    expect((await confirm(id)).statusCode).toBe(409);

    await b.must(support, "POST", `/api/amounts/${lower}/code`);
    await b.must(support, "POST", `/api/amounts/${lower}/confirm`, { code: app.codeOf(OWNER) });
    expect((await ours(number)).items[0]).toMatchObject({
      ...{ status: "approved", way: "code", answeredByName: "متجر ليان" },
    });
    expect((await b.get(number)).events.at(-1)?.note).toBe("وافق متجر ليان برمز وصل هاتفه");
  });

  test("المندوب لا يرسله ولا يكتبه", async () => {
    const number = await atDoor();
    const id = await request(b.cookies.courier, number, 45_000);
    expect((await b.call(b.cookies.courier, "POST", `/api/amounts/${id}/code`)).statusCode).toBe(
      403,
    );
  });
});

describe("قاعدة صاحب الحساب", () => {
  test("توافق عنه مرة واحدة في الشحنة، ولا يعرف أحد غيره نسبته", async () => {
    await setRules({ minPercent: 90 });
    const number = await atDoor();
    await request(b.cookies.courier, number, 45_000);
    const { items } = await ours(number);
    expect(items[0]).toMatchObject({ status: "approved", way: "rule", answeredByName: null });
    expect(await read(number)).toMatchObject({
      codAmount: 45_000,
      amount: { text: "كان 50,000 د.ع، ووافقنا عليه عنك حسب قاعدتك" },
    });
    expect((await read(number, manager)).amount.text).toContain("وافق عليه المتجر مسبقاً");
    await request(b.cookies.courier, number, 44_750);
    expect((await ours(number)).items[0]?.status).toBe("waiting");

    const under = await atDoor();
    await request(b.cookies.courier, under, 44_750);
    expect((await ours(under)).items[0]?.status).toBe("waiting");
    // صعد إلى ما تقبله القاعدة، فلا يعرف أنه بلغه
    await request(b.cookies.courier, under, 45_000);
    expect((await ours(under)).items[0]?.status).toBe("waiting");

    expect((await manager.call("GET", "rules")).statusCode).toBe(403);
    const { rows } = await b.owner.query(
      `select before, after from audit_log where action = 'merchant.rules_updated'`,
    );
    expect(JSON.stringify(rows)).not.toContain("90");
    await setRules({});
  });

  test("فتح الطرد قاعدة يبدأ بها من يكتب شحنة جديدة", async () => {
    await setRules({ allowOpen: true });
    expect((await manager.must<MemberMe>("GET", "me")).current?.allowOpen).toBe(true);
    await setRules({});
  });

  test("النسبة لا تُقرأ من القاعدة إلا بصلاحية النظام", async () => {
    await setRules({ minPercent: 80 });
    const { rows } = await b.owner.query("select id from merchant_members where job = 'owner'");
    const his = { id: rows[0].id, merchantId: b.shop } as Member;
    const seen = await b.db.asMember(his, (tx) => tx.execute(sql`select * from merchant_rules`));
    expect(seen.rows).toEqual([]);
    await setRules({});
  });
});
