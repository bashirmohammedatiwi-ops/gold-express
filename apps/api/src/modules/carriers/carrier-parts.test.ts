/** سلّمت الشركة قسماً منها: التاجر يقرر المبلغ، وما رجع يبقى بعهدتها حتى يصل مخزننا */
import { randomUUID } from "node:crypto";
import type {
  BranchAlert,
  CarrierFile,
  CarrierParcel,
  CarrierStatuses,
  FollowUp,
  ShipmentAmounts,
} from "@dahab/shared";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import { fakeCompany, giveTo, startCarrier } from "../../../test/carrier.ts";
import { createMerchantApp, type Device } from "../../../test/merchant-app.ts";
import { checkLedger } from "../ledger-checks/nightly.ts";

let b: BranchWork;
let company: Awaited<ReturnType<typeof fakeCompany>>;
let owner: Device;
let support: string;
let id: number;
beforeAll(async () => {
  b = await createBranchWork();
  company = await fakeCompany();
  id = await startCarrier(b, "api", company.link());
  owner = await createMerchantApp(b).join("07801111111");
  await owner.must("PUT", "rules", { allowOpen: false, allowPartial: true, minPercent: null });
  support = await b.signIn(await b.addPerson("support", "branch", { branchId: b.basra.id }));
});
afterAll(async () => {
  await b.close();
  await company.close();
});

const file = () => b.must<CarrierFile>(b.cookies.admin, "GET", `/api/carriers/${id}`);
const refused = async () =>
  (await b.must<CarrierStatuses>(b.cookies.admin, "GET", `/api/carriers/${id}/statuses`)).refused;
const parcels = async (filter: string) =>
  (
    await b.must<{ items: CarrierParcel[] }>(
      b.cookies.manager,
      "GET",
      `/api/carriers/${id}/parcels?filter=${filter}`,
    )
  ).items;
const partOf = (number: string) => `${number}-R1`;

async function held(): Promise<string> {
  const number = await b.stored({ pieces: 3 });
  await giveTo(b, id, number);
  await b.app.background.runNow("carrier_send");
  return number;
}
async function hear(number: string, change: Parameters<typeof company.change>[1]) {
  company.change(number, change, true);
  await b.app.background.runNow("carrier_news");
}
/** المتابعة تسأل التاجر، فيوافق من تطبيقه */
async function agree(number: string, amount: number): Promise<void> {
  await b.must(support, "POST", `/api/shipments/${number}/amounts`, {
    ...{ requestId: randomUUID(), amount, note: null },
    back: { kind: "partial", pieces: 2, what: "قميص وحذاء" },
  });
  const { items } = await b.must<ShipmentAmounts>(
    support,
    "GET",
    `/api/shipments/${number}/amounts`,
  );
  await owner.must("POST", `amounts/${items[0]?.id}/answer`, { answer: "approve" });
}
const tell = (number: string, meaning: string, amount: number | null) =>
  b.call(support, "POST", `/api/carriers/${id}/results`, {
    ...{ requestId: randomUUID(), number, meaning, amount },
    ...{ reason: null, postponedTo: null, note: "" },
  });
const partial = (cash: number) => ({ status: "partially_delivered", cod_amount: cash });
/** وافق التاجر على 30,000 وسُجل ما حدث */
async function delivered(cash = 30_000): Promise<string> {
  const number = await held();
  await agree(number, 30_000);
  await hear(number, partial(cash));
  return number;
}

test("بلا موافقة التاجر لا يُسجل شيء: مهمة للمتابعة بما قبضته، وبعد يوم يعرف المدير", async () => {
  const number = await held();
  await hear(number, partial(30_000));
  expect((await b.get(number)).status).toBe("out_for_delivery");
  expect((await refused())[0]).toMatchObject({
    number,
    problem: expect.stringContaining("قسم منها"),
  });
  const { items } = await b.must<{ items: FollowUp[] }>(support, "GET", "/api/follow-ups");
  expect(items.find((task) => task.number === number)).toMatchObject({
    ...{ kind: "carrier_partial", party: "merchant" },
    note: expect.stringContaining("30,000"),
  });
  const late = async () =>
    (
      await b.must<BranchAlert[]>(
        b.cookies.manager,
        "GET",
        `/api/branch-alerts?branchId=${b.basra.id}`,
      )
    ).find(({ kind }) => kind === "carrier_news");
  expect(await late()).toBeUndefined();
  await b.owner.query("update carrier_updates set created_at = now() - interval '25 hours'");
  expect(await late()).toMatchObject({ count: 1, first: [{ id: number }] });
  // لا ينفع أن يسجله الموظف قبل التاجر
  expect((await tell(number, "partial", 30_000)).json()).toEqual({ asksMerchant: true });
  expect((await b.get(number)).status).toBe("out_for_delivery");

  await agree(number, 30_000);
  const told = await tell(number, "partial", 30_000);
  expect(told.statusCode, told.body).toBe(200);
  expect(await b.get(number)).toMatchObject({ status: "delivered", codAmount: 30_000 });
  expect(await late()).toBeUndefined();
  expect(await refused()).toEqual([]);
});

test("ما رجع بعهدة الشركة: أخبارها برقمها تصير عنه، ويُمسح به عند وصوله", async () => {
  const before = (await file()).money?.theirCash ?? 0;
  const number = await delivered();
  expect((await file()).money?.theirCash).toBe(before + 30_000);
  expect(await b.get(partOf(number))).toMatchObject({
    ...{ status: "out_for_delivery", direction: "return", codAmount: 0 },
  });
  expect((await parcels("returning")).map((one) => one.number)).toContain(partOf(number));

  // تعيد خبر التسليم نفسه، ثم تقول إنها أعادت ما بقي
  await hear(number, { status: "delivered" });
  await hear(number, { status: "returned" });
  expect(await refused()).toEqual([]);
  const back = await b.must(b.cookies.store, "POST", `/api/carriers/${id}/returns`, {
    ...{ branchId: b.basra.id, code: company.of(number).number },
  });
  expect(back).toEqual({ number: partOf(number), isReturning: true });
  expect((await b.get(partOf(number))).status).toBe("at_warehouse");
  expect((await parcels("ended")).map((one) => one.number)).toContain(partOf(number));
  expect((await b.get(number)).status).toBe("delivered");
  const checks = await b.db.asSystem((tx) => checkLedger(tx, "2026-01-01"));
  expect(checks.filter(({ failures }) => failures > 0)).toEqual([]);
});

test("قبضت غير ما وافق عليه التاجر: حق التاجر كما وافق، وسطرها وحده يقف", async () => {
  const number = await delivered(25_000);
  expect(await b.get(number)).toMatchObject({ status: "delivered", codAmount: 30_000 });
  expect((await file()).disputedLines).toBe(1);
});

test("وافق على قسم وقالت سُلّمت بمبلغ آخر: لا نخمّن، ويُسأل عنها", async () => {
  const number = await held();
  await agree(number, 30_000);
  await hear(number, { status: "delivered", cod_amount: 50_000 });
  expect((await b.get(number)).status).toBe("out_for_delivery");
  expect((await refused())[0]?.problem).toContain("أم كلها");
});

test("أُلغي التسليم: يعود ما رجع إلى أصله، ولا يبقى له سطر عند الشركة", async () => {
  const number = await delivered();
  await b.mustAct(b.cookies.manager, number, "correct_delivery", { note: "لم تُسلَّم" });
  expect((await b.get(number)).status).toBe("out_for_delivery");
  expect((await b.get(partOf(number))).status).toBe("cancelled");
  const still = (await parcels("held")).map((one) => one.number);
  expect(still).toContain(number);
  expect(still).not.toContain(partOf(number));

  // الشركة تكمل عملها، وأخبارها برقمها تصل الأصل
  await agree(number, 25_000);
  await hear(number, partial(25_000));
  expect(await b.get(number)).toMatchObject({ status: "delivered", codAmount: 25_000 });
  const again = await delivered();
  await b.mustAct(b.cookies.manager, again, "correct_delivery", { note: "لم تُسلَّم" });
  await hear(again, { status: "returned", cod_amount: 50_000 });
  expect((await parcels("returning")).map((one) => one.number)).toContain(again);
});

test("قالت سُلّمت كلها ثم قالت قسم منها: يقف مالها ويظهر السبب", async () => {
  const number = await held();
  await hear(number, { status: "delivered", cod_amount: 50_000 });
  const before = (await file()).disputedLines;
  await hear(number, partial(30_000));
  expect((await refused())[0]).toMatchObject({
    number,
    problem: expect.stringContaining("صحّحوا التسليم"),
  });
  expect((await file()).disputedLines).toBe(before + 1);
  // لا يسجله موظف كأنه معروف، والتصحيح يفتح الطريق إلى التاجر
  expect((await tell(number, "partial", 30_000)).statusCode).toBe(409);
  await b.mustAct(b.cookies.manager, number, "correct_delivery", { note: "سُلّم قسم منها" });
  await agree(number, 30_000);
  const told = await tell(number, "partial", 30_000);
  expect(told.statusCode, told.body).toBe(200);
  expect(await b.get(number)).toMatchObject({ status: "delivered", codAmount: 30_000 });
  expect((await file()).disputedLines).toBe(before);
});

test("غيّرت ما قبضته: يقف سطرها، وإذا رجعت إلى مبلغنا يُفك وحده", async () => {
  const number = await delivered();
  const before = (await file()).disputedLines;
  await hear(number, partial(20_000));
  expect((await file()).disputedLines).toBe(before + 1);
  await hear(number, partial(30_000));
  expect((await file()).disputedLines).toBe(before);
});

test("ما رجع لا يظهر في فروق الليل: لا مبلغ له عندنا، ونظامها يذكر مبلغ التسليم", async () => {
  const number = await delivered();
  await b.owner.query("delete from carrier_differences");
  await b.owner.query("delete from carrier_checks");
  // المهمة لا تبدأ قبل الثانية بتوقيت بغداد. نختبر موعدها ومطابقة الراجع في أي ساعة تشغيل.
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2099-03-01T01:59:59+03:00") });
  try {
    await b.app.background.runNow("carrier_night");
    expect((await file()).check).toBeNull();
    vi.setSystemTime(new Date("2099-03-01T02:00:00+03:00"));
    await b.app.background.runNow("carrier_night");
  } finally {
    vi.useRealTimers();
  }
  const { check } = await file();
  expect(check?.matched).toBeGreaterThan(0);
  expect(check?.differences.map((one) => one.number)).not.toContain(partOf(number));
});
