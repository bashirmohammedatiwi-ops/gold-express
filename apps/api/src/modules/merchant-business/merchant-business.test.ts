/** أسعار التاجر وزبائنه وتقريره، كما يقرؤها تطبيقه */
import type { OwnBusinessReport, OwnCustomerList, OwnFees, OwnPrices } from "@dahab/shared";
import readXlsx from "read-excel-file/node";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import type { Device } from "../../../test/merchant-app.ts";
import { createMerchantWork, type MerchantWork } from "../../../test/merchant-work.ts";

let b: BranchWork;
let m: MerchantWork;
let first: number;
let second: number;
let entry: Device;
let accountant: Device;

/** أيام بغداد قبل اليوم */
const day = (ago = 0) =>
  new Date(Date.now() + 3 * 3_600_000 - ago * 86_400_000).toISOString().slice(0, 10);
const file = async (path: string, by = m.owner) => {
  const res = await by.call("GET", `../exports/${path}`);
  expect(res.statusCode, res.body).toBe(200);
  return (await readXlsx(res.rawPayload)).map(({ data }) => data.flat().map(String));
};

beforeAll(async () => {
  b = await createBranchWork();
  m = await createMerchantWork(b);
  first = await m.store("المتجر الأول");
  second = await m.store("المتجر الثاني");
  entry = (await m.hire("order_entry", [first])).device;
  accountant = (await m.hire("accountant")).device;
});
afterAll(async () => {
  vi.restoreAllMocks();
  await b.close();
});

describe("الأسعار", () => {
  const prices = (query = "", by = m.owner) => by.must<OwnPrices>("GET", `prices${query}`);
  const basra = async (query = "") =>
    (await prices(query)).governorates.find(({ governorate }) => governorate === "basra");
  const agree = async (over: object) => {
    const checker = await b.signIn(await b.addPerson("hq_admin", "company"));
    const { id } = await b.must<{ id: number }>(b.cookies.admin, "POST", "/api/agreements", {
      ...{ merchantId: b.shop, storeId: null, startsAt: null, endsAt: null, returnFee: null },
      ...{ reason: "يرسل كمية كبيرة", rates: [], ...over },
    });
    await b.must(checker, "POST", `/api/agreements/${id}/decision`, { approve: true, note: "" });
  };
  const rate = (over: object) => ({
    ...{ originBranchId: null, areaId: null, governorate: null, isCenter: null, ...over },
  });

  test("السعر العام، ثم ما اتُّفق عليه معه، والمنطقة المختلفة وحدها تُذكر باسمها", async () => {
    expect(await basra()).toEqual({
      ...{ governorate: "basra", outskirts: null, areas: [] },
      center: { fee: 5000, returnFee: 0, isAgreed: false },
    });
    const endsAt = new Date(Date.now() + 20 * 86_400_000).toISOString();
    await agree({
      ...{ endsAt, returnFee: 1000 },
      rates: [
        rate({ governorate: "basra", fee: 4000 }),
        rate({ areaId: b.areas.zubair, fee: 3500 }),
        rate({ areaId: b.areas.mosul, fee: 4500 }),
      ],
    });
    // نصف المناطق بسعر ونصفها بآخر، فيُزاد ما يجعل العام عاماً
    await b.must(b.cookies.admin, "POST", "/api/areas", {
      ...{ governorate: "basra", name: "المعقل", isCenter: true, branchId: b.basra.id },
    });
    expect(await prices()).toMatchObject({ storeName: "المتجر الأول", agreedUntil: endsAt });
    expect(await basra()).toEqual({
      ...{ governorate: "basra", outskirts: null },
      center: { fee: 4000, returnFee: 1000, isAgreed: true },
      areas: [{ name: "الزبير", fee: 3500, returnFee: 1000, isAgreed: true }],
    });
    // ما يراه هو ما يدفعه
    const number = await m.create({ storeId: first });
    expect((await m.open(number)).fee).toBe(4000);
  });

  test("سعر متجر وحده، وموظف لا يرى الأجرة لا يراه، والتاجر الآخر يرى سعره هو", async () => {
    await agree({ storeId: second, rates: [rate({ governorate: "basra", fee: 3000 })] });
    expect((await basra(`?storeId=${second}`))?.center?.fee).toBe(3000);
    expect((await basra(`?storeId=${first}`))?.center?.fee).toBe(4000);
    expect((await entry.call("GET", "prices")).statusCode).toBe(403);
    expect((await m.stranger.call("GET", `prices?storeId=${first}`)).statusCode).toBe(404);
    const theirs = await prices("", m.stranger);
    expect(theirs).toMatchObject({ storeId: null, agreedUntil: null });
    expect(theirs.governorates.every(({ center }) => center?.isAgreed === false)).toBe(true);

    const [rows] = await file(`my-prices?format=xlsx&storeId=${first}`);
    expect(rows).toEqual(expect.arrayContaining(["البصرة", "الزبير", "3500", "4000", "نعم"]));
  });

  test("أجرة كل منطقة كما يحسبها الطلب، ليحملها الهاتف. ولا تصل من لا يراها ولا تاجراً آخر", async () => {
    const fees = (by: Device, store: number | null) =>
      by.call("GET", store === null ? "fees" : `fees?storeId=${store}`);
    for (const storeId of [first, second]) {
      const { groups } = (await fees(m.owner, storeId)).json<OwnFees>();
      const carried = groups.flatMap(({ fee, areaIds }) =>
        areaIds.map((areaId) => ({ areaId, fee })),
      );
      expect(carried.length).toBeGreaterThan(1);
      for (const { areaId, fee } of carried) {
        const quote = await m.owner.must<{ fee: number }>("POST", "quote", { storeId, areaId });
        expect(quote.fee).toBe(fee);
      }
    }
    expect((await fees(entry, first)).statusCode).toBe(403);
    expect((await fees(m.stranger, first)).statusCode).toBe(404);
    expect((await fees(m.stranger, null)).statusCode).toBe(200);
  });
});

describe("الزبائن", () => {
  const customers = async (query = "", by = m.owner) =>
    (await by.must<OwnCustomerList>("GET", `customer-list${query}`)).items;
  const phones = async (query = "", by = m.owner) =>
    (await customers(query, by)).map(({ phone }) => phone);
  const [MARYAM, SARA, HANA] = ["07705550301", "07705550302", "07705550303"];

  beforeEach(async () => {
    await b.owner.query("update shipments set status = 'cancelled'");
  });

  test("كل زبون مرة عند آخر طلب له، بأعداد طلباته من هذا التاجر وحده", async () => {
    const here = { storeId: first, recipientPhone: MARYAM };
    const old = await m.create({ ...here, recipientName: "مريم" });
    await m.create({ storeId: first, recipientPhone: SARA, recipientName: "سارة" });
    const back = await m.create(here);
    const last = await m.create({ ...here, recipientName: "مريم حسن" });
    await m.create({ recipientPhone: MARYAM, recipientName: "اسم عند غيره" }, m.stranger);
    await m.create({ recipientPhone: HANA }, m.stranger);
    await m.put(old, "status = 'delivered'");
    await m.put(back, "status = 'returned'");

    const [maryam, sara] = await customers();
    expect(maryam).toMatchObject({
      ...{ phone: MARYAM, name: "مريم حسن", governorate: "basra", areaName: "العشار" },
      ...{ orders: 3, arrived: 1, returned: 1, lastNumber: last },
    });
    expect(sara).toMatchObject({ phone: SARA, orders: 1 });
    expect(await phones("", m.stranger)).toEqual([HANA, MARYAM]);
    expect(await phones(`?q=${encodeURIComponent("مريم")}`)).toEqual([MARYAM]);
    expect(await phones(`?q=${SARA}`)).toEqual([SARA]);
    expect(await phones("?q=0302")).toEqual([SARA]);
    expect(await phones(`?q=${HANA}`)).toEqual([]);
    expect(await phones("?q=12")).toEqual([]);

    const [rows] = await file("my-customers?format=xlsx");
    expect(rows).toEqual(expect.arrayContaining([MARYAM, SARA, last]));
    expect(rows).not.toContain(HANA);
  });

  test("موظف متجر يرى زبائن متجره، ومن حذفه التاجر لا يعود إلا بطلب جديد", async () => {
    await m.create({ storeId: first, recipientPhone: MARYAM });
    // آخر طلب له في متجر لا يراه الموظف، فيراه عند آخر ما يراه هو
    await m.create({ storeId: second, recipientPhone: MARYAM });
    await m.create({ storeId: second, recipientPhone: SARA });
    const [only, ...others] = await customers("", entry);
    expect(only).toMatchObject({ phone: MARYAM, orders: 1 });
    expect(others).toEqual([]);
    expect((await accountant.call("GET", "customer-list")).statusCode).toBe(403);

    await b.must(b.cookies.admin, "PUT", "/api/modules/customers/switch", {
      ...{ branchId: null, enabled: true, isReady: true },
    });
    expect((await m.owner.call("POST", "customer-removals", { phone: SARA })).statusCode).toBe(200);
    expect(await phones()).toEqual([MARYAM]);
    await m.create({ storeId: second, recipientPhone: SARA });
    expect(await phones()).toEqual([SARA, MARYAM]);
  });

  test("الصفحات لا تكرر زبوناً ولا تنساه", async () => {
    const all: string[] = [];
    for (let n = 0; n < 55; n++) {
      const recipientPhone = `0770555${String(1000 + n)}`;
      all.unshift(recipientPhone);
      await b.owner.query(
        `insert into shipments (number, tracking_token, merchant_id, merchant_name, store_id,
            recipient_phone, governorate, address, cod_amount, pieces, allow_open,
            origin_branch_id, current_branch_id)
          values ($1, $1, $2, 'متجر ليان', $3, $4, 'basra', 'عنوان', 1000, 1, false, $5, $5)`,
        [`9${String(n).padStart(8, "0")}`, b.shop, first, recipientPhone, b.najaf.id],
      );
    }
    const page = await m.owner.must<OwnCustomerList>("GET", "customer-list");
    const rest = await m.owner.must<OwnCustomerList>(
      ...(["GET", `customer-list?cursor=${page.nextCursor}`] as const),
    );
    expect([...page.items, ...rest.items].map(({ phone }) => phone)).toEqual(all);
    expect(rest.nextCursor).toBe(null);
  });
});

describe("التقرير", () => {
  const report = (query = `?from=${day()}&to=${day()}`, by = m.owner) =>
    by.must<OwnBusinessReport>("GET", `report${query}`);

  beforeEach(async () => {
    await b.owner.query("update shipments set created_at = created_at - interval '100 days'");
  });

  test("ما أُضيف في هذه الأيام وما صار به، والراجع بأسبابه، والمال لما وصل وحده", async () => {
    const make = (over: object = {}) => m.create({ storeId: first, codAmount: 40_000, ...over });
    const [arrived, part, cancelled] = [await make(), await make(), await make()];
    const back = await make({ governorate: "nineveh", areaId: b.areas.mosul });
    const coming = await make({ storeId: second });
    await make();
    await m.put(arrived, "status = 'delivered'");
    await m.put(part, "status = 'partially_delivered', cod_amount = 25000");
    await m.put(back, "status = 'returned', failure_reason = 'refused'");
    await m.put(
      coming,
      "direction = 'return', status = 'at_warehouse', failure_reason = 'refused'",
    );
    await m.put(cancelled, "status = 'cancelled'");
    // القسم الذي رجع من طلب وصل ليس طلباً آخر
    const split = await make();
    await m.put(
      split,
      `split_from_id = (select id from shipments where number = '${part}'),
      direction = 'return', status = 'at_warehouse'`,
    );

    expect(await report()).toMatchObject({
      ...{ created: 6, arrived: 2, returned: 2, running: 1, cancelled: 1, lost: 0 },
      ...{ arrivedPerHundred: 50, collected: 65_000, fees: 8000, net: 57_000 },
      reasons: [{ reason: "refused", text: "رفض الطلب", count: 2 }],
      governorates: [
        { governorate: "basra", created: 5, arrived: 2, returned: 1 },
        { governorate: "nineveh", created: 1, arrived: 0, returned: 1 },
      ],
      stores: [
        { storeName: "المتجر الأول", created: 5, arrived: 2, returned: 1 },
        { storeName: "المتجر الثاني", created: 1, arrived: 0, returned: 1 },
      ],
    });
    // كل عدد يفتح ما يعدّه
    const days = `from=${day()}&to=${day()}`;
    expect(await m.numbers(`mark=returned&${days}`)).toEqual([coming, back]);
    expect(await m.numbers(`reason=refused&governorate=nineveh&${days}`)).toEqual([back]);
    expect(await m.numbers(`place=arrived&${days}`)).toEqual([part, arrived]);

    expect((await report(`?${days}&storeId=${second}`)).created).toBe(1);
    expect(await report(`?${days}`, m.stranger)).toMatchObject({
      ...{ created: 0, collected: 0, arrivedPerHundred: null, reasons: [], stores: [] },
    });
    // من لا يرى الأجرة لا يعرفها من الصافي
    expect(await report(`?${days}`, entry)).toMatchObject({ created: 5, fees: null, net: null });
    const sheets = await file(`my-report?format=xlsx&${days}`);
    expect(sheets[0]).toEqual(expect.arrayContaining(["وصل من كل 100 طلب", "50", "57000"]));
    expect(sheets[1]).toEqual(expect.arrayContaining(["رفض الطلب", "2"]));
  });

  test("أيام معكوسة أو أطول من ثلاثة أشهر مرفوضة، والمحاسب عمله الكشوف", async () => {
    for (const query of [`?from=${day()}&to=${day(1)}`, `?from=${day(92)}&to=${day()}`]) {
      expect((await m.owner.call("GET", `report${query}`)).json().fields).toHaveProperty("to");
    }
    expect((await report(`?from=${day(91)}&to=${day()}`)).created).toBe(0);
    expect((await accountant.call("GET", `report?from=${day()}&to=${day()}`)).statusCode).toBe(403);
  });
});
