/** إغلاق فرع: لا يُغلق وفيه عهدة أو مال أو عمل، وكل سبب يفتح ما عدّه */
import type {
  AuditList,
  BranchClosing,
  ClosingItem,
  ListedReason,
  ShipmentList,
} from "@dahab/shared";
import { Client } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import { OWNER_URL } from "../../../test/env.ts";
import { deliverBy, putInBox, resetMoney } from "../../../test/money.ts";
import type { Person } from "../../../test/world.ts";

let w: BranchWork;
let admin: string;
let cashier: Person;

beforeAll(async () => {
  w = await createBranchWork();
  admin = w.cookies.admin;
  cashier = await w.addPerson("accountant", "branch", { branchId: w.basra.id });
});
beforeEach(async () => {
  await resetMoney(w);
  await w.owner.query("delete from trips; update branches set is_active = true");
});
afterAll(() => w.close());

const patch = (id: number, body: object, by = admin) =>
  w.call(by, "PATCH", `/api/branches/${id}`, body);
const close = (id = w.basra.id, by = admin) =>
  patch(id, { isActive: false, closeReason: "انتقل عمله إلى الزبير" }, by);
const read = (id = w.basra.id, by = admin) =>
  w.must<BranchClosing>(by, "GET", `/api/branches/${id}/closing`);
const listed = (reason: ListedReason, id = w.basra.id, by = admin) =>
  w.must<{ items: ClosingItem[]; count: number }>(
    by,
    "GET",
    `/api/branches/${id}/closing-items?reason=${reason}`,
  );
const shipmentsOf = async (filter: string) =>
  (await w.must<ShipmentList>(admin, "GET", `/api/shipments?open=true&${filter}`)).items.length;
/** السبب وحده في هذا الفرع: رقمه ومبلغه، وقائمته تساويه، والإغلاق مرفوض به */
async function blocks(reason: ListedReason, amount: number | null, id = w.basra.id) {
  const { reasons } = await read(id);
  expect(reasons).toContainEqual({ reason, count: 1, amount });
  const { items, count } = await listed(reason, id);
  expect(count).toBe(1);
  const refused = await close(id);
  expect(refused.statusCode).toBe(409);
  expect(refused.json().code).toBe("branch_not_empty");
  const [item] = items;
  if (!item) throw new Error("nothing listed");
  expect(item.amount).toBe(amount);
  return item;
}

describe("ما يمنع الإغلاق", () => {
  test("شحناته المفتوحة، وشحنات غيره التي فيه الآن، كما تعدّها قائمة الشحنات", async () => {
    await w.stored();
    await w.stored({ governorate: "nineveh", areaId: w.areas.mosul });
    expect((await read()).reasons).toEqual([
      { reason: "shipments", count: await shipmentsOf(`branchId=${w.basra.id}`), amount: null },
      { reason: "passing", count: await shipmentsOf(`atBranchId=${w.basra.id}`), amount: null },
    ]);
    // الفرع المرسل يبقى مسؤولاً عنها حتى تنتهي
    expect((await read(w.najaf.id)).reasons).toEqual([
      { reason: "shipments", count: 2, amount: null },
    ]);
    expect((await close()).json()).toMatchObject({
      code: "branch_not_empty",
      message: expect.stringContaining("شحنات مفتوحة منه أو إليه: 1"),
    });
  });

  test("رحلة لم تنتهِ، في الفرعين", async () => {
    const { id } = await w.must<{ id: number }>(w.cookies.najafStore, "POST", "/api/trips", {
      fromBranchId: w.najaf.id,
      toBranchId: w.basra.id,
      driverId: w.people.najafDriver.id,
      vehicle: null,
      expectedAt: new Date(Date.now() + 3_600_000).toISOString(),
      isRelay: false,
    });
    expect(await blocks("trips", null)).toMatchObject({ key: String(id), title: `رحلة ${id}` });
    await blocks("trips", null, w.najaf.id);
  });

  test("مندوب معه شحنة، ومندوب معه نقد، وتاجر لم يُدفع له", async () => {
    await deliverBy(w, w.people.courier, w.cookies.courier, await w.stored(), 50_000);
    expect(await blocks("courier_cash", 50_000)).toMatchObject({
      key: w.people.courier.id,
      detail: "لم يُعدّ نقده",
    });
    // المتجر من النجف، فرصيده يمنع إغلاق النجف لا البصرة
    expect(await blocks("merchants", 45_000, w.najaf.id)).toMatchObject({
      key: String(w.shop),
      detail: "من شحنة واحدة",
    });
    // نقدها قد يكون خرج من صندوقه مع من يسلّمها، ولو نُقل التاجر إلى فرع آخر بعدها
    await w.owner.query(
      `insert into payouts (merchant_id, merchant_name, branch_id, status, method, amount,
         line_count, due_at, prepared_by_name, prepared_by)
       values ($1, 'متجر ليان', $2, 'requested', 'at_branch', 45000, 1, now(), 'محاسب', $3)`,
      [w.shop, w.basra.id, cashier.id],
    );
    expect(await blocks("payouts", 45_000)).toMatchObject({ detail: "تنتظر المراجعة" });
    await w.goOut(w.people.courier2, await w.stored());
    expect(await blocks("courier_shipments", null)).toMatchObject({
      key: w.people.courier2.id,
      detail: "معه شحنة واحدة",
    });
  });

  test("نقد في صندوق، وتمويل في الطريق إليه، وقضية مفتوحة", async () => {
    await putInBox(w, cashier.id, w.basra.id, 250_000);
    expect(await blocks("boxes", 250_000)).toMatchObject({ detail: "في صندوقه نقد" });
    await w.must(admin, "POST", "/api/cash-transfers", {
      kind: "fund",
      branchId: w.basra.id,
      amount: 1_000_000,
    });
    // المبلغ في التوريد نفسه لمن يحق له، لا هنا
    await blocks("transfers", null);
    const number = await w.stored();
    await w.must(w.cookies.store, "POST", "/api/cases", {
      ...{ kind: "incomplete_data", number, courierId: null, merchantId: null, branchId: null },
      ...{ value: 0, note: "العنوان ناقص" },
    });
    expect((await blocks("cases", null)).detail).toContain(number);
  });

  test("من يعدّ النقد يرى السبب بلا مبلغه", async () => {
    await deliverBy(w, w.people.courier, w.cookies.courier, await w.stored(), 50_000);
    await putInBox(w, cashier.id, w.basra.id, 250_000);
    const { key } = await w.must<{ key: string }>(admin, "POST", "/api/roles", {
      ...{ label: "محاسب يغلق الفروع", hint: "للاختبار", requiresMfa: true, grants: [] },
      ...{ scopes: ["company"], permissions: ["branches.write", "cash.receive"] },
    });
    const counter = await w.signIn(await w.addPerson(key, "company"));
    const { reasons } = await read(w.basra.id, counter);
    expect(reasons.map(({ amount }) => amount)).toEqual(reasons.map(() => null));
    for (const reason of ["courier_cash", "boxes"] as const) {
      const { items } = await listed(reason, w.basra.id, counter);
      expect(items.map(({ amount }) => amount)).toEqual([null]);
    }
  });
});

describe("الإغلاق نفسه", () => {
  test("الفارغ يُغلق بسبب مكتوب، ويخرج موظفوه، ويُكتب في السجل، ثم يعود", async () => {
    const cookie = await w.signIn(cashier);
    expect(await read()).toMatchObject({ isActive: true, reasons: [] });
    const silent = await patch(w.basra.id, { isActive: false });
    expect(silent.statusCode).toBe(422);
    expect(silent.json().fields).toMatchObject({ closeReason: expect.any(String) });
    expect((await close()).statusCode).toBe(200);
    // طلب مكرر لا يكتب شيئاً ثانياً
    expect((await close()).statusCode).toBe(200);
    expect((await w.call(cookie, "GET", "/api/auth/me")).statusCode).toBe(401);
    expect(await read()).toMatchObject({ isActive: false, reasons: [] });

    expect((await patch(w.basra.id, { isActive: true })).statusCode).toBe(200);
    const { items } = await w.must<AuditList>(admin, "GET", "/api/audit");
    const ofBasra = items.filter(({ action }) => action.startsWith("branch."));
    expect(ofBasra.slice(0, 2)).toMatchObject([
      { action: "branch.reopened" },
      { action: "branch.closed", after: { reason: "انتقل عمله إلى الزبير" } },
    ]);
    expect(ofBasra.filter(({ action }) => action === "branch.closed")).toHaveLength(1);
  });

  test("لا يراه ولا يفعله من لا يغلق الفروع", async () => {
    const { manager } = w.cookies;
    const url = `/api/branches/${w.basra.id}/closing`;
    expect((await w.call(manager, "GET", url)).statusCode).toBe(403);
    expect((await w.call(manager, "GET", `${url}-items?reason=boxes`)).statusCode).toBe(403);
    expect((await close(w.basra.id, manager)).statusCode).toBe(403);
  });

  test("المغلق لا يبدأ فيه عمل: لا شحنة ولا رحلة ولا تمويل", async () => {
    expect((await close()).statusCode).toBe(200);
    await expect(w.create()).rejects.toThrow(/not_served|لا نوصل|areaId/);
    const trip = await w.call(w.cookies.najafStore, "POST", "/api/trips", {
      ...{ fromBranchId: w.najaf.id, toBranchId: w.basra.id, driverId: w.people.najafDriver.id },
      ...{ vehicle: null, isRelay: false },
      expectedAt: new Date(Date.now() + 3_600_000).toISOString(),
    });
    expect(trip.json().fields).toMatchObject({ toBranchId: expect.any(String) });
    const fund = await w.call(admin, "POST", "/api/cash-transfers", {
      ...{ kind: "fund", branchId: w.basra.id, amount: 1_000_000 },
    });
    expect(fund.json().fields).toMatchObject({ branchId: expect.any(String) });
  });

  test("شحنة تُسجل لحظة الإغلاق: الإغلاق ينتظرها ثم يعدّها", async () => {
    const other = new Client({ connectionString: OWNER_URL });
    await other.connect();
    try {
      // معاملة تسجل شحنة إليه ولم تنتهِ بعد
      await other.query("begin");
      await other.query("select 1 from branches where id = $1 for key share", [w.basra.id]);
      const closing = close();
      await w.create();
      await other.query("commit");
      expect((await closing).json()).toMatchObject({ code: "branch_not_empty" });
    } finally {
      await other.end();
    }
  });
});
