import { randomUUID } from "node:crypto";
import type {
  OwnShipment,
  OwnShipmentCounts,
  OwnShipmentList,
  Shipment,
  Team,
} from "@dahab/shared";
import { sql } from "drizzle-orm";
import readXlsx from "read-excel-file/node";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import { createMerchantApp, type Device } from "../../../test/merchant-app.ts";
import type { Member } from "../../lib/member.ts";

let b: BranchWork;
let app: ReturnType<typeof createMerchantApp>;
let karrada: number;
let mansour: number;
let owner: Device;
let manager: Device;
let entry: Device;
let entryId: number;
let packing: Device;
let viewer: Device;
let accountant: Device;
const OWNER = "07801111111";
let next = 0;

const store = async (name: string, merchantId = b.shop) =>
  (
    await b.must<{ id: number }>(b.cookies.admin, "POST", `/api/merchants/${merchantId}/stores`, {
      ...{ name, branchId: b.najaf.id, address: null },
    })
  ).id;
const hire = async (job: string, storeIds: number[], over: object = {}) => {
  const phone = `0782${String(3_000_000 + next++)}`;
  await owner.must("POST", "owner-code");
  await b.owner.query("delete from login_throttle where key like 'code:%'");
  const { id } = await owner.must<{ id: number }>("POST", "team", {
    ...{ fullName: `${job} ${next}`, phone, job, storeIds, onlyOwn: false },
    ...{ code: app.codeOf(OWNER), ...over },
  });
  return { id, device: await app.join(phone) };
};

const body = (over: object = {}) => ({
  requestId: randomUUID(),
  storeId: karrada,
  reference: null,
  recipientName: "مريم حسن",
  recipientPhone: "07705550121",
  recipientPhone2: null,
  governorate: "basra",
  areaId: b.areas.ashar,
  address: "قرب جامع الرشيد",
  codAmount: 45_000,
  declaredValue: null,
  pieces: 1,
  description: null,
  notes: null,
  allowOpen: false,
  ...over,
});
const create = (by: Device, over: object = {}) =>
  by.must<OwnShipment>("POST", "shipments", body(over));
const list = (by: Device, query: string) => by.must<OwnShipmentList>("GET", `shipments?${query}`);
const numbers = async (by: Device, query: string) =>
  (await list(by, query)).items.map(({ number }) => number);

beforeAll(async () => {
  b = await createBranchWork();
  app = createMerchantApp(b);
  karrada = await store("الكرادة");
  mansour = await store("المنصور");
  owner = await app.join(OWNER);
  manager = (await hire("store_manager", [karrada])).device;
  ({ id: entryId, device: entry } = await hire("order_entry", [karrada]));
  packing = (await hire("packing", [karrada])).device;
  viewer = (await hire("viewer", [mansour])).device;
  accountant = (await hire("accountant", [])).device;
});
afterAll(async () => {
  vi.restoreAllMocks();
  await b.close();
});

test("ما قرأته الكاميرا يفتح شحنة هذا الرقم وحدها، بملصقنا أو بوصله", async () => {
  const { number } = await create(owner, { reference: "77100" });
  await create(owner, { reference: "771009" });
  const read = (code: string, by = owner) => numbers(by, `code=${encodeURIComponent(code)}`);
  expect(await read(number)).toEqual([number]);
  expect(await read("77100")).toEqual([number]);
  expect(await read("مريم حسن")).toEqual([]);
  // متجرها غير متجره
  expect(await read(number, viewer)).toEqual([]);
});

describe("الإنشاء", () => {
  test("شحنة من التطبيق تصل فرع المتجر بسعرها، وفيها اسم من أنشأها", async () => {
    const made = await create(manager);
    expect(made).toMatchObject({
      ...{
        title: "جاهزة للاستلام",
        stage: "yours",
        storeName: "الكرادة",
        fee: 5000,
        net: 40_000,
        mayEdit: true,
      },
      steps: [{ title: "أُنشئت", by: "store_manager 1" }],
    });
    const ours = await b.must<Shipment>(
      b.cookies.najafStore,
      "GET",
      `/api/shipments/${made.number}`,
    );
    expect(ours).toMatchObject({ merchantName: "متجر ليان", status: "new", fee: 5000 });
  });

  test("إعادة الإرسال لا تكرر الشحنة، ورقم الطلب لا يصلح لزميله", async () => {
    const sent = body();
    const first = await entry.must<OwnShipment>("POST", "shipments", sent);
    const again = await entry.must<OwnShipment>("POST", "shipments", sent);
    expect(again.number).toBe(first.number);
    expect((await manager.call("POST", "shipments", sent)).statusCode).toBe(409);
  });

  test("متجر ليس من متاجره مرفوض، وبلا متجر كذلك", async () => {
    for (const storeId of [mansour, null]) {
      const res = await entry.call("POST", "shipments", body({ storeId }));
      expect(res.json().fields).toHaveProperty("storeId");
    }
  });

  test("التجهيز والاطلاع والمحاسب لا ينشئون", async () => {
    for (const by of [packing, viewer, accountant]) {
      expect((await by.call("POST", "shipments", body())).statusCode).toBe(403);
    }
  });

  test("45 بدل 45,000 تُسأل، والمبلغ من مضاعفات 250، والقيمة لازمة فوق 250,000 وللمدفوعة", async () => {
    const wrong = async (over: object) =>
      Object.keys((await entry.call("POST", "shipments", body(over))).json().fields);
    expect(await wrong({ codAmount: 45 })).toEqual(["codAmount"]);
    expect(await wrong({ codAmount: 45_100 })).toEqual(["codAmount"]);
    expect(await wrong({ codAmount: 0 })).toEqual(["declaredValue"]);
    expect(await wrong({ codAmount: 300_000 })).toEqual(["declaredValue"]);
    expect(await wrong({ codAmount: 300_000, declaredValue: 200_000 })).toEqual(["declaredValue"]);
    await create(entry, { codAmount: 0, declaredValue: 60_000 });
  });

  test("منطقة لا نوصل إليها: جملة تخصه، بلا كلام عن صفحة أسعارنا", async () => {
    const { id } = await b.must<{ id: number }>(b.cookies.admin, "POST", "/api/areas", {
      ...{ governorate: "basra", name: "الفاو", isCenter: false, branchId: b.basra.id },
    });
    const res = await entry.call("POST", "shipments", body({ areaId: id }));
    expect(res.json()).toMatchObject({ code: "no_price", message: expect.stringMatching(/تواصل/) });
  });

  test("مناطق محافظته أولاً، ولو سبقتها غيرها في ترتيب الحروف", async () => {
    for (const branch of [b.basra, b.najaf]) {
      await b.must(b.cookies.admin, "POST", "/api/areas", {
        ...{ governorate: branch === b.najaf ? "najaf" : "basra", name: "الأمير" },
        ...{ isCenter: true, branchId: branch.id },
      });
    }
    const areas = await entry.must<{ name: string; governorate: string }[]>("GET", "areas");
    const same = areas.filter(({ name }) => name === "الأمير");
    expect(same.map(({ governorate }) => governorate)).toEqual(["najaf", "basra"]);
    expect(areas[0]?.governorate).toBe("najaf");
  });

  test("التاجر الموقوف يتابع الجاري ولا ينشئ جديداً", async () => {
    await b.owner.query("update merchants set is_active = false where id = $1", [b.shop]);
    const res = await entry.call("POST", "shipments", body());
    const seen = await entry.call("GET", "shipments");
    await b.owner.query("update merchants set is_active = true where id = $1", [b.shop]);
    expect(res.statusCode).toBe(403);
    expect(seen.statusCode).toBe(200);
  });

  test("البحث بهاتف الزبون يجد طلبه، ولو صح الهاتف رقمَ شحنة", async () => {
    const { number } = await create(owner, { recipientPhone: "07701230004" });
    expect(await numbers(owner, "q=07701230004")).toEqual([number]);
  });

  test("رسالة الزبون تُرتب في الحقول، وما فيه شك يبقى فارغاً", async () => {
    const text = "اريد القميص الازرق\nمريم حسن 07705550121\nالبصرة العشار قرب جامع الرشيد\n45 الف";
    expect(await entry.must("POST", "message-reading", { text })).toMatchObject({
      ...{ name: "مريم حسن", phone: "07705550121", areaId: b.areas.ashar, codAmount: 45_000 },
    });
    expect(await entry.must("POST", "message-reading", { text: "45 الف بعد الخصم" })).toMatchObject(
      { codAmount: null },
    );
  });
});

describe("من يرى ماذا", () => {
  test("موظف متجر الكرادة لا يجد شحنة المنصور: لا في القائمة ولا البحث ولا الرابط ولا الملف", async () => {
    const { number } = await create(owner, { storeId: mansour, recipientName: "نور كاظم" });
    expect(await numbers(owner, "view=running")).toContain(number);
    expect(await numbers(entry, "view=running")).not.toContain(number);
    for (const q of [number, "نور كاظم", "07705550121", "50121"]) {
      expect(await numbers(entry, `q=${encodeURIComponent(q)}`)).not.toContain(number);
      expect(await numbers(viewer, `q=${encodeURIComponent(q)}`)).toContain(number);
    }
    for (const [method, path] of [
      ["GET", `shipments/${number}`],
      ["POST", `shipments/${number}/cancel`],
    ] as const) {
      expect((await entry.call(method, path)).statusCode).toBe(404);
    }
  });

  test("من لا يرى الأجرة لا يرى «يصلك» ولا كل ما يكشفها: الشاشة، والمعاينة، والخطأ", async () => {
    const made = await create(entry, { codAmount: 3000 });
    expect(made).toMatchObject({ fee: null, net: null, need: null });
    expect(JSON.stringify(made)).not.toMatch(/5000|-2000/);
    const quoted = await entry.call("POST", "quote", { storeId: karrada, areaId: b.areas.ashar });
    expect(quoted.statusCode).toBe(403);
    // ومن يراها يُنبَّه أن المبلغ لا يغطيها
    const seen = await manager.must<OwnShipment>("GET", `shipments/${made.number}`);
    expect(seen).toMatchObject({ need: "below_fee", net: -2000 });
    expect(await numbers(manager, "view=needs")).toContain(made.number);
    expect(await numbers(entry, "view=needs")).not.toContain(made.number);
  });

  test("المحاسب يعمل على الكشوف، ولا يفتح شحنات المتاجر وزبائنها", async () => {
    expect((await accountant.call("GET", "shipments")).statusCode).toBe(403);
  });

  test("نُقل موظف من متجر إلى آخر: يرى الجديد فقط، ولا يرى شحناته القديمة", async () => {
    const { id, device } = await hire("order_entry", [karrada]);
    const { number } = await create(device);
    await owner.must("PUT", `team/${id}`, {
      ...{ fullName: "منقول", job: "order_entry", storeIds: [mansour], onlyOwn: false },
    });
    expect((await device.call("GET", `shipments/${number}`)).statusCode).toBe(404);
    expect((await create(device, { storeId: mansour })).storeName).toBe("المنصور");
  });

  test("«يرى شحناته فقط»", async () => {
    const { device } = await hire("order_entry", [karrada], { onlyOwn: true });
    const mine = await create(device);
    const other = await create(entry);
    expect(await numbers(device, "view=running")).toEqual([mine.number]);
    expect((await device.call("GET", `shipments/${other.number}`)).statusCode).toBe(404);
  });

  test("تاجر بلا متاجر: موظفه يرى شحناته كلها", async () => {
    const boss = await app.join("07802222222");
    await b.owner.query("delete from login_throttle where key like 'code:%'");
    const phone = "07829999999";
    await boss.must("POST", "team", {
      ...{ fullName: "زيد", phone, job: "order_entry", storeIds: [], onlyOwn: false },
    });
    const his = await app.join(phone);
    const { number } = await create(his, { storeId: null });
    expect(await numbers(boss, "view=running")).toEqual([number]);
    expect(await numbers(his, "view=running")).toEqual([number]);
    expect((await owner.call("GET", `shipments/${number}`)).statusCode).toBe(404);
  });

  test("الموظف الموقوف لا يرى ولا ينشئ من أول طلب", async () => {
    const { id, device } = await hire("order_entry", [karrada]);
    await create(device);
    await owner.must("POST", `team/${id}/stop`);
    expect((await device.call("GET", "shipments")).statusCode).toBe(401);
    expect((await device.call("POST", "shipments", body())).statusCode).toBe(401);
  });
});

describe("قبل الاستلام وبعده", () => {
  test("يعدّلها فتُحسب أجرتها من جديد، ويلغيها، ويبقى ذلك في سجل الفريق باسمه", async () => {
    const { number } = await create(entry);
    const { requestId: _, storeId: _store, ...form } = body({ areaId: b.areas.zubair });
    const edited = await entry.must<OwnShipment>("PUT", `shipments/${number}`, {
      ...{ ...form, codAmount: 40_000 },
    });
    expect(edited).toMatchObject({ areaName: "الزبير", codAmount: 40_000 });
    expect(await entry.must("POST", `shipments/${number}/cancel`)).toMatchObject({
      ...{ title: "ملغاة", stage: null, mayEdit: false },
    });
    const { items } = await owner.must<{ items: { title: string; actorName: string }[] }>(
      "GET",
      `team-log?memberId=${entryId}`,
    );
    expect(items.slice(0, 3).map(({ title }) => title)).toEqual([
      "ألغى شحنة",
      "عدّل شحنة",
      "أنشأ شحنة",
    ]);
  });

  test("بعد أن نستلمها لا يغيّرها ولا يلغيها وحده", async () => {
    const { number } = await create(entry);
    await b.mustAct(b.cookies.najafStore, number, "warehouse_in");
    const { requestId: _, storeId: _store, ...form } = body({ codAmount: 10_000 });
    expect((await entry.call("PUT", `shipments/${number}`, form)).statusCode).toBe(409);
    expect((await owner.call("POST", `shipments/${number}/cancel`)).statusCode).toBe(409);
    expect(await entry.must("GET", `shipments/${number}`)).toMatchObject({
      ...{ codAmount: 45_000, mayEdit: false, title: "في المخزن", stage: "stored" },
      steps: [{ title: "أُنشئت" }, { title: "دخلت المخزن", by: "النجف" }],
    });
  });

  test("الرقم الخطأ والعنوان الناقص في «تحتاجك» حتى يُصححا، والراجعة في قسمها", async () => {
    const out = async (reason: string) => {
      const { number } = await create(owner);
      await b.owner.query(
        `update shipments set status = 'out_for_delivery', failure_reason = $2,
           attempt_failed_at = now(), address_failed_at = case when $2 = 'address_problem' then now() end
         where number = $1`,
        [number, reason],
      );
      return number;
    };
    const phone = await out("wrong_number");
    const address = await out("address_problem");
    const silent = await out("no_answer");
    const { items } = await list(owner, "view=needs");
    const titles = new Map(items.map(({ number, title }) => [number, title]));
    expect(titles.get(phone)).toBe("رقم الهاتف خطأ");
    expect(titles.get(address)).toBe("العنوان ناقص");
    expect(titles.has(silent)).toBe(false);

    const before = await owner.must<OwnShipmentCounts>("GET", "shipment-counts");
    await b.owner.query("update shipments set return_decided_at = now() where number = any($1)", [
      [phone, address],
    ]);
    const after = await owner.must<OwnShipmentCounts>("GET", "shipment-counts");
    expect(after).toMatchObject({
      ...{ needs: before.needs - 2, running: before.running - 2, returning: 2 },
    });
    expect(await numbers(owner, "view=returning")).toEqual([address, phone]);
  });
});

describe("القاعدة نفسها", () => {
  /** كأن خطأ في الكود نسي الشروط كلها */
  const asEntry = async <T extends object>(query: string): Promise<T[]> => {
    const { members } = await owner.must<Team>("GET", "team");
    const { id } = members.find((one) => one.id === entryId) as { id: number };
    const member = { id, merchantId: b.shop } as Member;
    return b.db.asMember(member, async (tx) => (await tx.execute(sql.raw(query))).rows as T[]);
  };

  test("لا يقرأ إلا شحنات متجره، ولا أحداث غيرها", async () => {
    await create(owner, { storeId: mansour });
    expect(await asEntry("select distinct merchant_id, store_id from shipments")).toEqual([
      { merchant_id: b.shop, store_id: karrada },
    ]);
    expect(
      await asEntry(`select e.id from shipment_events e
        left join shipments s on s.id = e.shipment_id where s.id is null`),
    ).toEqual([]);
  });

  test("لا يكتب في شحنة استلمناها، ولا ينقل شحنة، ولا يجعلها مسلّمة", async () => {
    const { number } = await create(entry);
    const change = (set: string) =>
      asEntry(`update shipments set ${set} where number = '${number}' returning id`);
    await expect(change("status = 'delivered'")).rejects.toThrow();
    await expect(change(`store_id = ${mansour}`)).rejects.toThrow();
    await b.mustAct(b.cookies.najafStore, number, "warehouse_in");
    expect(await change("cod_amount = 1000")).toEqual([]);
  });
});

describe("الملفات", () => {
  const download = (by: Device, name: string) =>
    b.app.inject({ url: `/api/exports/${name}`, cookies: by.cookies });

  test("القائمة والشحنة لصاحب الحساب، ومغلقة لمن لم يُفتح له التنزيل", async () => {
    const { number } = await create(owner);
    for (const name of [`my-shipments?view=running&`, `my-shipment?number=${number}&`]) {
      for (const format of ["xlsx", "pdf"]) {
        expect((await download(owner, `${name}format=${format}`)).statusCode).toBe(200);
      }
      expect((await download(manager, `${name}format=xlsx`)).statusCode).toBe(403);
    }
  });

  test("ملفه بكلمات شاشته، وما كتبه هو يبقى كما كتبه", async () => {
    const { number } = await create(owner, {
      notes: "هذه شحنة مستعجلة",
      fragile: true,
      parcelSize: "large",
    });
    const words = async (name: string) => {
      const sheets = await readXlsx((await download(owner, `${name}format=xlsx`)).rawPayload);
      return sheets.flatMap(({ sheet, data }) => [sheet, ...data.flat()]).map(String);
    };
    const list = await words("my-shipments?place=yours&");
    expect(list).toEqual(expect.arrayContaining(["الطلبات", "رقم الطلب", "جاهز للاستلام"]));
    expect(list.filter((cell) => cell.includes("شحن"))).toEqual([]);
    const one = await words(`my-shipment?number=${number}&`);
    expect(one.filter((cell) => cell.includes("شحن"))).toEqual(["هذه شحنة مستعجلة"]);
    for (const cells of [one, list]) expect(cells).toContain("قابل للكسر · كبير");
  });

  test("حد اليوم للحساب مع كل موظفيه", async () => {
    await b.owner.query(
      `insert into audit_log (action, merchant_id, entity_id, after)
       values ('export.downloaded', $1, 'my-shipments', '{"rows": 20000}')`,
      [b.shop],
    );
    const res = await download(owner, "my-shipments?view=running&format=xlsx");
    expect(res.json()).toMatchObject({ code: "exports_limit" });
  });
});
