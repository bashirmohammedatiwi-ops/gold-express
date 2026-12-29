import type { MerchantActivity, ProfitLines, Reason, ShipmentTotals } from "@dahab/shared";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import { resetMoney } from "../../../test/money.ts";

/** ملف التاجر: كم يرسل كل أسبوع، وهل يخف، ولماذا يرجع عليه، وربحنا منه */

let w: BranchWork;
let shop: number;
let shops = 0;

beforeAll(async () => {
  w = await createBranchWork();
});
beforeEach(async () => {
  await resetMoney(w);
  shops += 1;
  shop = await addShop(w.najaf.id);
});
afterAll(() => w.close());

const addShop = async (branchId: number) =>
  (
    await w.must<{ id: number }>(w.cookies.admin, "POST", "/api/merchants", {
      ...{ name: `متجر ${shops}`, phone: `0780400${String(1000 + shops)}`, branchId },
      ...{ address: null, goodsType: null, allowOpen: false },
    })
  ).id;
const read = (cookie = w.cookies.admin, id = shop) =>
  w.must<MerchantActivity>(cookie, "GET", `/api/merchants/${id}/activity`);
/** أضيفت قبل هذه الأيام */
const sentAgo = async (days: number, times = 1) => {
  for (let index = 0; index < times; index += 1) {
    const number = await w.create({ merchantId: shop });
    await w.owner.query(
      "update shipments set created_at = created_at - make_interval(days => $1) where number = $2",
      [days, number],
    );
  }
};
const usually = async (perWeek: number, weeks: number, from: number) => {
  for (let week = from; week < from + weeks; week += 1) await sentAgo(week * 7, perWeek);
};

test("اثنا عشر أسبوعاً متساوية تنتهي اليوم، وما قبلها خارجها", async () => {
  await sentAgo(0, 2);
  await sentAgo(6);
  await sentAgo(7);
  await sentAgo(83);
  await sentAgo(84);
  const { weeks, returns, fading, from, to } = await read();
  expect(weeks.map(({ sent }) => sent)).toEqual([1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 3]);
  expect([weeks[0]?.from, weeks.at(-1)?.to]).toEqual([from, to]);
  expect(returns).toEqual({ sent: 5, returned: 0, reasons: [] });
  expect(fading).toBeNull();
});

test("ينبه عن الذي نزل إلى نصف معتاده، ثم عن الذي سكت، ولا ينبه عن المتوقف عندنا", async () => {
  await usually(4, 6, 2);
  await sentAgo(1, 2);
  expect((await read()).fading).toEqual({ kind: "fewer", usual: 4, last: 2 });
  await w.owner.query(
    `update shipments set created_at = created_at - interval '6 days'
     where merchant_id = $1 and created_at > now() - interval '3 days'`,
    [shop],
  );
  expect((await read()).fading).toEqual({ kind: "silent", usual: 4, days: 7 });
  await w.must(w.cookies.admin, "PATCH", `/api/merchants/${shop}`, {
    ...{ isActive: false, stopReason: "ترك العمل" },
  });
  expect((await read()).fading).toBeNull();
});

test("الراجع بسببه الأصلي ومعه تفصيله، وعدده هو ما يفتحه فلتر السبب", async () => {
  const [reason] = (await w.must<Reason[]>(w.cookies.admin, "GET", "/api/reasons")).filter(
    ({ code }) => code === "refused",
  );
  if (!reason) throw new Error("no reason");
  const { id: detail } = await w.must<{ id: number }>(w.cookies.admin, "POST", "/api/reasons", {
    ...{ under: "reason", parentId: reason.id, label: "وجدها أرخص" },
  });
  const numbers = [];
  for (let index = 0; index < 4; index += 1) numbers.push(await w.create({ merchantId: shop }));
  const send = (reasonId: number | null, number: string | undefined) =>
    w.owner.query("update shipments set direction = 'return', reason_id = $1 where number = $2", [
      reasonId,
      number,
    ]);
  await send(reason.id, numbers[0]);
  await send(detail, numbers[1]);
  await send(null, numbers[2]);
  const { returns } = await read();
  expect(returns).toEqual({
    ...{ sent: 4, returned: 3 },
    reasons: [
      { id: reason.id, label: reason.label, count: 2 },
      { id: null, label: "بلا سبب مسجل", count: 1 },
    ],
  });
  const { count } = await w.must<ShipmentTotals>(
    w.cookies.admin,
    "GET",
    `/api/shipments/totals?merchantId=${shop}&direction=return&reasonId=${reason.id}`,
  );
  expect(count).toBe(2);
});

test("ربحنا منه يساوي تقرير الأرباح، ومنه أجرة دفعها من رفض، ولا يراه من لا يرى الحسابات", async () => {
  const [taken, refused] = [await w.stored(), await w.stored()];
  await w.goOut(w.people.courier, taken, refused);
  await w.accept(w.people.courier);
  await w.owner.query("update shipments set went_out_at = went_out_at - interval '1 hour'");
  await w.mustAct(w.cookies.courier, taken, "deliver", { collected: 50_000 });
  await w.mustAct(w.cookies.supervisor, refused, "fail_attempt", {
    ...{ reason: "refused", courierId: w.people.courier.id, feePaid: true },
  });
  // تاجر آخر لا يدخل ربحه هنا
  expect((await read()).profit).toMatchObject({ fees: 0, profit: 0, delivered: 0 });
  const { profit, from, to } = await read(w.cookies.admin, w.shop);
  expect(profit).toMatchObject({ fees: 10_000, delivered: 2 });
  const { total } = await w.must<ProfitLines>(
    w.cookies.admin,
    "GET",
    `/api/reports/profits/lines?branchId=${w.basra.id}&merchantId=${w.shop}&from=${from}&to=${to}`,
  );
  expect({ ...total, delivered: 2 }).toEqual(profit);

  // فرعه يراه ولم يقع عنده شيء منه، وموظف المخزن يرى العمل بلا المال
  const region = await w.signIn(
    await w.addPerson("region_manager", "region", { regionId: w.south.id }),
  );
  expect((await read(region, w.shop)).profit).toEqual(profit);
  const najafManager = await w.signIn(
    await w.addPerson("branch_manager", "branch", { branchId: w.najaf.id }),
  );
  expect((await read(najafManager, w.shop)).profit).toMatchObject({ fees: 0, delivered: 0 });
  expect((await read(w.cookies.najafStore, w.shop)).profit).toBeNull();
});

test("لا يفتحه فرع لا يستلم منه، ولا المندوب", async () => {
  const status = async (cookie: string) =>
    (await w.call(cookie, "GET", `/api/merchants/${shop}/activity`)).statusCode;
  expect(await status(w.cookies.mosulManager)).toBe(404);
  expect(await status(w.cookies.courier)).toBe(403);
});
