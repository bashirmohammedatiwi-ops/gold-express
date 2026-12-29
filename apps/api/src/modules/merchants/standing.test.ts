import type { FollowUp, Merchant, MerchantFile, MerchantList } from "@dahab/shared";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";

/** الموثوق والمتوقف والمعفى من المتابعة: السبب مع كل حال، وما يتغير لشحناته */

let w: BranchWork;
let support: string;

beforeAll(async () => {
  w = await createBranchWork();
  support = await w.signIn(await w.addPerson("support", "branch", { branchId: w.basra.id }));
});
beforeEach(() =>
  w.owner.query(
    `update merchants set is_active = true, stop_reason = null, trust_reason = null,
       no_follow_up_reason = null`,
  ),
);
afterAll(() => w.close());

const change = (body: object, cookie = w.cookies.admin) =>
  w.call(cookie, "PATCH", `/api/merchants/${w.shop}`, body);
const mustChange = async (body: object) => {
  const res = await change(body);
  expect(res.statusCode, res.body).toBe(200);
};
const file = () => w.must<MerchantFile>(w.cookies.admin, "GET", `/api/merchants/${w.shop}`);
const listed = async (status: string): Promise<Merchant[]> =>
  (await w.must<MerchantList>(w.cookies.admin, "GET", `/api/merchants?status=${status}`)).items;

const taskOf = async (number: string) =>
  (await w.must<{ items: FollowUp[] }>(support, "GET", "/api/follow-ups")).items.find(
    (one) => one.number === number,
  );
/** زيارة فشلت، ورجعت بعدها إلى المخزن */
const visited = async (number: string) => {
  // يوم المندوب السابق انتهى
  await w.owner.query("delete from courier_days");
  const { ok, message } = await w.goOut(w.people.courier, number);
  expect(ok, message).toBe(true);
  await w.mustAct(w.cookies.courier, number, "fail_attempt", { reason: "no_answer" });
  await w.scanAll(w.cookies.store, "back", [number], { courierId: w.people.courier.id });
};
const stateOf = async (number: string) => {
  const { rows } = await w.owner.query(
    "select attempts, direction from shipments where number = $1",
    [number],
  );
  return rows[0];
};

test("الموثوق بسببه، ومن أُوقف لا يبقى موثوقاً", async () => {
  await mustChange({ trustReason: "معنا منذ سنتين بلا مشكلة" });
  expect(await listed("trusted")).toMatchObject([
    { id: w.shop, trustReason: "معنا منذ سنتين بلا مشكلة", isActive: true },
  ]);
  const both = await change({ isActive: false, stopReason: "ديون", trustReason: "نثق به" });
  expect(both.json().fields).toHaveProperty("trustReason");
  await mustChange({ isActive: false, stopReason: "بضاعة ممنوعة" });
  expect(await file()).toMatchObject({ stopReason: "بضاعة ممنوعة", trustReason: null });
  expect(await listed("trusted")).toEqual([]);
  expect(await listed("inactive")).toHaveLength(1);
  // عاد، فلا يعود موثوقاً وحده
  await mustChange({ isActive: true });
  expect(await file()).toMatchObject({ stopReason: null, trustReason: null });
  const { rows } = await w.owner.query(
    `select after from audit_log where action = 'merchant.updated' and entity_id = $1
     order by id limit 1`,
    [String(w.shop)],
  );
  expect(rows[0].after).toEqual({ trustReason: "معنا منذ سنتين بلا مشكلة" });
});

test("المعفى: لا مهمة متابعة، وتُعاد زياراتها، وبعد آخرها يتأكد راجعها وحده", async () => {
  await mustChange({ noFollowUpReason: "طلب ألا نتصل بزبائنه" });
  expect(await listed("no_follow_up")).toHaveLength(1);
  const number = await w.stored();
  await visited(number);
  expect(await taskOf(number)).toBeUndefined();
  await w.app.background.runNow("automatic_steps");
  expect(await stateOf(number)).toEqual({ attempts: 1, direction: "forward" });
  for (const _ of [2, 3]) {
    await w.passDays(1);
    await visited(number);
    await w.app.background.runNow("automatic_steps");
  }
  expect(await stateOf(number)).toEqual({ attempts: 3, direction: "return" });
  expect(await taskOf(number)).toBeUndefined();
  const { events } = await w.get(number);
  expect(events.find(({ type }) => type === "confirm_return")).toMatchObject({
    actorName: "تلقائي",
  });
});

test("الغالية من تاجر معفى يتابعها موظف، وغير المعفى كما كان", async () => {
  const usual = await w.stored();
  await visited(usual);
  expect(await taskOf(usual)).toMatchObject({ kind: "no_answer" });
  await mustChange({ noFollowUpReason: "طلب ألا نتصل بزبائنه" });
  const dear = await w.stored({ codAmount: 3_000_000 });
  await visited(dear);
  expect(await taskOf(dear)).toMatchObject({ kind: "high_value" });
});

test("من لا يعدّل التجار لا يغيّر حالهم", async () => {
  expect((await change({ trustReason: "صديقي" }, w.cookies.witness)).statusCode).toBe(403);
  // مدير فرع آخر لا يراه
  expect(
    (await change({ trustReason: "صديقي" }, w.cookies.mosulManager)).statusCode,
  ).toBeGreaterThanOrEqual(403);
  expect(await file()).toMatchObject({ trustReason: null });
});
