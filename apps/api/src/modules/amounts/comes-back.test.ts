import { randomUUID } from "node:crypto";
import type {
  BranchAlert,
  CourierAppDay,
  CourierDay,
  CourierResultAnswer,
  FollowUp,
  OwnAmountAsk,
  OwnShipment,
  ShipmentAmounts,
  ShipmentChanges,
} from "@dahab/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import { createMerchantApp, type Device } from "../../../test/merchant-app.ts";
import { balances, resetMoney } from "../../../test/money.ts";
import { checkLedger } from "../ledger-checks/nightly.ts";
import { approvalCode } from "./offline-approval.ts";

/** يأخذ الزبون قسماً أو يبدّل، والباقي يرجع شحنة مرتبطة حتى تصل التاجر */

let w: BranchWork;
let owner: Device;
let clerk: Device;
let support: string;
const OWNER = "07801111111";

beforeAll(async () => {
  w = await createBranchWork();
  const app = createMerchantApp(w);
  owner = await app.join(OWNER);
  await owner.must("POST", "owner-code");
  const person = { fullName: "حيدر", phone: "07825000001", job: "store_manager" };
  await owner.must("POST", "team", {
    ...{ ...person, storeIds: [], onlyOwn: false, code: app.codeOf(OWNER) },
  });
  clerk = await app.join(person.phone);
  support = await w.signIn(await w.addPerson("support", "branch", { branchId: w.basra.id }));
});
beforeEach(async () => {
  await w.owner.query("truncate unplaced_results, amount_requests, shipment_changes cascade");
  await resetMoney(w);
  await setPartial(true);
});
afterAll(() => w.close());

const { stringify } = JSON;
const setPartial = (allowPartial: boolean) =>
  owner.must("PUT", "rules", { allowOpen: false, allowPartial, minPercent: null });
const atDoor = async (over: object = {}): Promise<string> => {
  const number = await w.stored({ pieces: 3, ...over });
  await w.goOut(w.people.courier, number);
  await w.accept(w.people.courier);
  return number;
};
const PARTIAL = { kind: "partial", pieces: 2, what: "قميص أزرق وحذاء" };
const SWAP = { kind: "swap", pieces: 1, what: "حذاء قياس 41" };
const ask = (number: string, amount: number, back: object = PARTIAL, by = w.cookies.courier) =>
  w.call(by, "POST", `/api/shipments/${number}/amounts`, {
    ...{ requestId: randomUUID(), amount, back, note: null },
  });
const lastOf = async (number: string) =>
  (await w.must<ShipmentAmounts>(support, "GET", `/api/shipments/${number}/amounts`)).items[0];
const approve = async (number: string, by = clerk) => {
  const { id } = (await lastOf(number)) ?? {};
  return by.must<OwnShipment>("POST", `amounts/${id}/answer`, { answer: "approve" });
};
const agreed = async (amount = 30_000, back: object = PARTIAL, over: object = {}) => {
  const number = await atDoor(over);
  const res = await ask(number, amount, back);
  if (res.statusCode !== 200) throw new Error(res.body);
  await approve(number);
  return number;
};
const stopOf = async (number: string) =>
  (await w.must<CourierAppDay>(w.cookies.courier, "GET", "/api/courier-app/day")).stops.find(
    (stop) => stop.number === number,
  );
const deliver = async (number: string, collected: number, over: object = {}) => {
  const now = new Date().toISOString();
  const record = { requestId: randomUUID(), number, result: "deliver", collected };
  const [answer] = await w.must<CourierResultAnswer[]>(
    w.cookies.courier,
    "POST",
    "/api/courier-app/results",
    { sentAt: now, results: [{ ...record, at: now, knownAt: now, ...over }] },
  );
  return answer;
};
const partOf = (number: string) => w.get(`${number}-R1`);
const back = (number: string, code = number) =>
  w.scanAll(w.cookies.store, "back", [code], { courierId: w.people.courier.id });
const undo = (number: string, operation = "correct_delivery") =>
  w.act(w.cookies.manager, number, operation, { note: "لم يستلمها" });

describe("الموافقة", () => {
  test("يرى موظف التاجر ما يرجع، وليس تخفيضاً فلا يُحسب من حده", async () => {
    const number = await atDoor({ codAmount: 200_000 });
    expect((await ask(number, 30_000)).statusCode).toBe(200);
    const [waiting] = await clerk.must<OwnAmountAsk[]>("GET", "amounts");
    // حده 10,000، والفرق هنا 170,000
    expect(waiting).toMatchObject({
      ...{ number, kind: "partial", before: 200_000, after: 30_000, overLimit: null },
      back: "قطعتان: قميص أزرق وحذاء",
    });
    expect((await approve(number)).amount.text).toContain("يرجع إليك قطعتان: قميص أزرق وحذاء");
    expect(await stopOf(number)).toMatchObject({
      ...{ codAmount: 30_000, back: "قطعتان: قميص أزرق وحذاء" },
      askedAmount: { kind: "partial", status: "approved" },
    });
  });

  test("المتابعة تقرأ للتاجر ما يريده الزبون كله", async () => {
    const number = await atDoor();
    await ask(number, 30_000);
    await w.owner.query("update follow_ups set next_at = now()");
    const { items } = await w.must<{ items: FollowUp[] }>(support, "GET", "/api/follow-ups");
    expect(stringify(items)).toContain(
      "الزبون يأخذ قسماً منها ويدفع 30,000 د.ع بدل 50,000 د.ع، ويرجع قطعتان",
    );
  });

  test.each([
    ["تاجر لا يقبل التجزئة", 30_000, PARTIAL, 409, false],
    ["قسم بثمنها كله", 50_000, PARTIAL, 422, true],
    ["بلا ما يرجع", 30_000, { ...PARTIAL, what: " " }, 422, true],
    ["أكثر من قطعها", 30_000, { ...PARTIAL, pieces: 99 }, 422, true],
    ["كل قطعها على أنها قسم", 30_000, { ...PARTIAL, pieces: 3 }, 422, true],
    ["تبديل بثمن أعلى", 60_000, SWAP, 200, true],
    ["تبديل عند من لا يقبل التجزئة", 50_000, SWAP, 200, false],
  ])("%s", async (_, amount, wanted, status, allowsPartial) => {
    await setPartial(allowsPartial);
    expect((await ask(await atDoor(), amount, wanted)).statusCode).toBe(status);
  });

  test("غيّر الزبون رأيه وأخذها كلها: يعود مبلغها بلا سؤال التاجر", async () => {
    const number = await agreed();
    const whole = `/api/shipments/${number}/amounts/whole`;
    expect((await w.call(w.cookies.courier2, "POST", whole)).statusCode).toBe(403);
    await w.must(w.cookies.courier, "POST", whole);
    expect(await stopOf(number)).toMatchObject({ codAmount: 50_000, back: null });
    expect((await deliver(number, 50_000))?.outcome).toBe("saved");
    expect(await w.get(number)).toMatchObject({ status: "delivered", parts: [] });
  });
});

describe("عند التسليم", () => {
  test("يُقبض المتفق عليه، والباقي شحنة راجعة بعهدة المندوب وبلا مبلغ ولا أجرة", async () => {
    const number = await agreed();
    expect((await deliver(number, 30_000))?.outcome).toBe("saved");
    expect(await w.get(number)).toMatchObject({
      ...{ status: "partially_delivered", codAmount: 30_000 },
      parts: [{ number: `${number}-R1`, status: "out_for_delivery" }],
    });
    expect(await partOf(number)).toMatchObject({
      ...{ splitFrom: number, direction: "return", status: "out_for_delivery" },
      ...{ codAmount: 0, fee: 0, pieces: 2, description: "قميص أزرق وحذاء", reference: null },
      // ثمن ما لم يأخذه، لتعويضه إذا ضاع
      declaredValue: 20_000,
    });
    expect(await stopOf(`${number}-R1`)).toMatchObject({ state: "returning" });
    expect(await balances(w)).toMatchObject({ courier_cash: 30_000, merchant_due: 25_000 });
  });

  test("في التبديل قيمة الراجع قيمة ما أخذه الزبون، ولو لم يتغير المبلغ", async () => {
    const number = await agreed(50_000, SWAP);
    await deliver(number, 50_000);
    expect((await w.get(number)).status).toBe("partially_delivered");
    expect(await partOf(number)).toMatchObject({ declaredValue: 50_000, pieces: 1 });
  });

  test("لم تصله الموافقة فسلّمها كلها بمبلغها الأول: مسلّمة كلها ولا زيادة عنده", async () => {
    const number = await agreed();
    const before = new Date(Date.now() - 60_000).toISOString();
    expect((await deliver(number, 50_000, { knownAt: before }))?.outcome).toBe("saved");
    expect(await w.get(number)).toMatchObject({
      ...{ status: "delivered", codAmount: 50_000, parts: [] },
    });
    expect(await balances(w)).toMatchObject({ courier_cash: 50_000, merchant_due: 45_000 });
  });

  test("لا نتيجة تُسجل على الراجع، ولا يُسأل الزبون عنه", async () => {
    const number = await agreed();
    await deliver(number, 30_000);
    const visit = { result: "fail_attempt", collected: undefined, reason: "no_answer" };
    for (const over of [{ collected: 0 }, visit, { ...visit, result: "not_reached" }]) {
      expect((await deliver(`${number}-R1`, 0, over))?.outcome).not.toBe("saved");
    }
    expect((await stopOf(`${number}-R1`))?.state).toBe("returning");
    expect((await partOf(number)).operations).not.toContain("deliver");
  });
});

describe("بلا إنترنت، والموافقة برمز من الفرع", () => {
  const before = new Date(Date.now() - 3_600_000).toISOString();
  const codeFor = (number: string, by = support) =>
    w.call(by, "POST", `/api/shipments/${number}/amounts/approval-code`);
  const mustCode = async (number: string): Promise<string> => {
    const res = await codeFor(number);
    if (res.statusCode !== 200) throw new Error(res.body);
    return res.json().code;
  };
  /** طلبتها المتابعة نقلاً عن المندوب، ووافق التاجر */
  const askedForHim = async (amount: number, back: object | null = PARTIAL) => {
    const number = await atDoor();
    const wish = back ? { back } : { reason: "cannot_pay" };
    await w.must(support, "POST", `/api/shipments/${number}/amounts`, {
      ...{ requestId: randomUUID(), amount, note: null, ...wish },
    });
    await approve(number);
    return number;
  };

  test("لا رمز قبل موافقة التاجر، ولا لغير المتابعة والمشرف", async () => {
    const number = await atDoor();
    await ask(number, 30_000);
    expect((await codeFor(number)).json().code).toBe("not_approved");
    await approve(number);
    expect((await codeFor(number, w.cookies.courier)).statusCode).toBe(403);
    expect((await codeFor(number, w.cookies.store)).statusCode).toBe(403);
    expect(await mustCode(number)).toMatch(/^\d{6}$/);
    expect((await w.get(number)).events.some(({ type }) => type === "approval_code")).toBe(true);
  });

  test("يحسبه هاتفه من مفتاحه هو والشحنة والمبلغ وما يرجع", async () => {
    const number = await askedForHim(30_000);
    const day = await w.must<CourierAppDay>(w.cookies.courier, "GET", "/api/courier-app/day");
    const approved = { kind: "partial", after: 30_000, backPieces: 2 } as const;
    const code = await mustCode(number);
    expect(approvalCode(day.approvalKey, number, approved)).toBe(code);
    expect(approvalCode(day.approvalKey, number, { ...approved, after: 29_000 })).not.toBe(code);
  });

  test("الرمز نفسه في الهاتف: هذه القيم مكتوبة أيضاً في approval_code_test.dart", () => {
    const partial = { kind: "partial", after: 30_000, backPieces: 2 } as const;
    const less = { kind: "amount", after: 45_000, backPieces: null } as const;
    expect(approvalCode("dGVzdC1rZXk", "DX-1", partial)).toBe("989153");
    expect(approvalCode("dGVzdC1rZXk", "DX-1", less)).toBe("791903");
  });

  test("سمع الرمز فاستلم ما يرجع: تُحفظ جزئية، ولو لم تصله الموافقة", async () => {
    const number = await askedForHim(30_000);
    const over = { knownAt: before, approvalCode: await mustCode(number) };
    expect((await deliver(number, 30_000, over))?.outcome).toBe("saved");
    expect(await w.get(number)).toMatchObject({ status: "partially_delivered", codAmount: 30_000 });
    expect((await partOf(number)).direction).toBe("return");
  });

  test("سعر أقل: يُحفظ، ولا يُطلب منه تأكيد ما سمعه", async () => {
    const number = await askedForHim(45_000, null);
    const over = { knownAt: before, approvalCode: await mustCode(number) };
    expect((await deliver(number, 45_000, over))?.outcome).toBe("saved");
    const { items } = await w.must<ShipmentChanges>(
      ...([support, "GET", `/api/shipments/${number}/changes`] as const),
    );
    expect(items[0]).toMatchObject({ kind: "amount", status: "seen" });
  });

  test("رمز لا يطابق ما وافق عليه التاجر: يحكم المشرف", async () => {
    const number = await atDoor();
    const over = { knownAt: before, approvalCode: "123456" };
    expect((await deliver(number, 30_000, over))?.outcome).toBe("supervisor");
  });
});

describe("وافق التاجر ولم يعد المندوب", () => {
  const visit = { collected: undefined };

  test("لا تُحسب زيارة، ويراها المشرف، وتبقى أول ما يراه المندوب في زيارتها التالية", async () => {
    const number = await agreed();
    const { attempts } = await w.get(number);
    const blamed = { ...visit, result: "fail_attempt", reason: "price_difference" };
    expect((await deliver(number, 0, blamed))?.message).toContain("وافق التاجر");
    expect((await deliver(number, 0, { ...visit, result: "not_reached" }))?.outcome).toBe("saved");
    const { attempts: after, events } = await w.get(number);
    expect(after).toBe(attempts - 1);
    expect(events.find(({ type }) => type === "not_reached")?.details).toEqual({ promised: true });

    const alerts = await w.must<BranchAlert[]>(
      ...([w.cookies.manager, "GET", `/api/branch-alerts?branchId=${w.basra.id}`] as const),
    );
    expect(alerts.find(({ kind }) => kind === "not_returned")?.first[0]?.id).toBe(number);
    await w.owner.query("update shipments set listed_at = now() where number = $1", [number]);
    expect((await stopOf(number))?.askedAmount?.status).toBe("approved");
  });

  test("رفض التاجر: اختلاف السعر زيارة كغيرها", async () => {
    const number = await atDoor();
    await ask(number, 30_000);
    await clerk.must("POST", `amounts/${(await lastOf(number))?.id}/answer`, { answer: "refuse" });
    const blamed = { ...visit, result: "fail_attempt", reason: "price_difference" };
    expect((await deliver(number, 0, blamed))?.outcome).toBe("saved");
    expect((await w.get(number)).attempts).toBe(1);
  });
});

describe("قيمتها بعد الاتفاق", () => {
  const EARLIER = () => new Date(Date.now() - 60_000).toISOString();

  test("ضاعت قبل التسليم: يُعوَّض التاجر عنها كلها، لا عن القسم المتفق عليه", async () => {
    const number = await agreed(10_000);
    await w.mustAct(w.cookies.manager, number, "declare_lost", { note: "ضاعت من المندوب" });
    const { rows } = await w.owner.query(
      `select basis, amount::int from compensations
       where shipment_id = (select id from shipments where number = $1)`,
      [number],
    );
    expect(rows).toEqual([{ basis: "collected", amount: 45_000 }]);
  });

  test("اتفاقان: قيمة الراجع من مبلغها الأول، و«أخذها كلها» تلغي الاثنين", async () => {
    const twice = async () => {
      const number = await agreed(30_000);
      await ask(number, 20_000, { ...PARTIAL, what: "كلها عدا القميص" });
      await approve(number);
      return number;
    };
    const number = await twice();
    await deliver(number, 20_000);
    expect(await partOf(number)).toMatchObject({ declaredValue: 30_000 });

    const whole = await twice();
    await w.must(w.cookies.courier, "POST", `/api/shipments/${whole}/amounts/whole`);
    expect(await stopOf(whole)).toMatchObject({ codAmount: 50_000, value: 50_000, back: null });
  });

  test("تبديل غالية بمبلغ صغير لا يسقط رمز التسليم، ويبقى بعد تصحيحه", async () => {
    const number = await atDoor({ codAmount: 1_200_000 });
    await ask(number, 100_000, SWAP);
    await approve(number);
    expect(await stopOf(number)).toMatchObject({ value: 1_200_000, proof: { need: "code" } });
    await w.mustAct(w.cookies.manager, number, "force_deliver", { note: "أكد الزبون" });
    await undo(number);
    expect(await stopOf(number)).toMatchObject({ value: 1_200_000, proof: { need: "code" } });
  });

  test.each([
    ["بالمبلغ نفسه", 50_000],
    ["بمبلغ أعلى", 60_000],
  ])("قال إنه لم يعلم بتبديل %s: تُحفظ، ويسأل المشرف الزبون قبل إقفال يومه", async (_, amount) => {
    const number = await agreed(amount, SWAP);
    expect((await deliver(number, 50_000, { knownAt: EARLIER() }))?.outcome).toBe("saved");
    expect(await w.get(number)).toMatchObject({ status: "delivered", codAmount: 50_000 });
    const { unplaced } = await w.must<CourierDay>(
      ...([w.cookies.manager, "GET", `/api/couriers/${w.people.courier.id}/day`] as const),
    );
    expect(unplaced).toMatchObject([{ number, message: expect.stringContaining("حذاء قياس 41") }]);
    const own = await owner.must<OwnShipment>("GET", `shipments/${number}`);
    expect(stringify(own)).not.toContain("يرجع إليك");
  });
});

describe("رجوعه إلى التاجر", () => {
  test("يُقبل بملصق الأصل أو ملصقه، ويمشي طريق كل راجع بلا أجرة", async () => {
    const number = await agreed();
    await deliver(number, 30_000);
    expect(await back(number)).toMatchObject({ ok: true });
    expect(await partOf(number)).toMatchObject({ status: "at_warehouse", direction: "return" });
    const due = await balances(w);
    await w.owner.query(
      "update shipments set current_branch_id = origin_branch_id where number = $1",
      [`${number}-R1`],
    );
    const session = await w.openSession(
      ...([w.cookies.najafStore, "to_merchant", { merchantId: w.shop }, w.najaf] as const),
    );
    const { scan } = await w.scan(w.cookies.najafStore, session, `${number}-R1`);
    expect(scan).toMatchObject({ ok: true });
    expect(await balances(w)).toEqual(due);
  });

  test("يُقبل بملصق التاجر أيضاً، وعليه رقم وصله", async () => {
    const number = await agreed(30_000, PARTIAL, { reference: "ABC-77" });
    await deliver(number, 30_000);
    expect(await back(number, "ABC-77")).toMatchObject({ ok: true });
    expect((await partOf(number)).status).toBe("at_warehouse");
  });

  test("يراه التاجر راجعاً إليه، ومعه أصله", async () => {
    const number = await agreed();
    await deliver(number, 30_000);
    const part = await owner.must<OwnShipment>("GET", `shipments/${number}-R1`);
    expect(part).toMatchObject({ title: "راجعة إليك", codAmount: 0 });
    expect(part.steps[0]?.title).toBe(`رجعت من شحنتك ${number}`);
    const whole = await owner.must<OwnShipment>("GET", `shipments/${number}`);
    expect(whole.steps.at(-1)?.title).toBe("سُلّمت، ويرجع إليك قطعتان: قميص أزرق وحذاء");
  });
});

describe("تصحيح التسليم", () => {
  test("يعود الراجع إلى أصله، ثم يُسلَّم القسم من جديد برقم آخر", async () => {
    const number = await agreed();
    await deliver(number, 30_000);
    expect((await undo(number)).statusCode).toBe(200);
    expect((await partOf(number)).status).toBe("cancelled");
    expect(await balances(w)).toEqual({});
    await deliver(number, 30_000);
    expect((await w.get(number)).parts.map(({ status }) => status)).toEqual([
      "cancelled",
      "out_for_delivery",
    ]);
    expect((await w.get(`${number}-R2`)).splitFrom).toBe(number);
  });

  test("وكان الراجع مبلّغاً عنه: تُغلق قضيته معه", async () => {
    const number = await agreed();
    await deliver(number, 30_000);
    await w.mustAct(w.cookies.manager, `${number}-R1`, "report_missing", { note: "ضاع" });
    expect((await undo(number)).statusCode).toBe(200);
    const { rows } = await w.owner.query(
      `select closed_at is not null as closed from cases
       where shipment_id = (select id from shipments where number = $1)`,
      [`${number}-R1`],
    );
    expect(rows).toEqual([{ closed: true }]);
  });

  test("غادر الراجع الفرع، فلا يُلغى التسليم وحده", async () => {
    const number = await agreed();
    await deliver(number, 30_000);
    await back(number);
    await w.owner.query(
      "update shipments set current_branch_id = origin_branch_id where number = $1",
      [`${number}-R1`],
    );
    expect((await undo(number)).json()).toMatchObject({ code: "part_has_left" });
    expect((await w.get(number)).status).toBe("partially_delivered");
  });
});

test("فحص الدفتر يعدّ التسليم الجزئي تسليماً", async () => {
  await deliver(await agreed(), 30_000);
  const failed = (await w.db.asSystem((tx) => checkLedger(tx, "2026-01-01"))).filter(
    // مسح المال بين الاختبارات يصفّر الأرصدة وحدها
    ({ code, failures }) => failures > 0 && code !== "account_moves",
  );
  expect(failed).toEqual([]);
});
