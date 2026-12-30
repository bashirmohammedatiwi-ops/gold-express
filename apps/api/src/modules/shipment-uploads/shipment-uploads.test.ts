import type { OwnShipmentList, ShipmentTotals, Upload, UploadSummary } from "@dahab/shared";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import writeXlsxFile from "write-excel-file/node";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import { createMerchantApp, type Device } from "../../../test/merchant-app.ts";
import { readTableFile } from "../../lib/tables/table-file.ts";

const OWNER = "07801111111";
const HEADERS = ["رقم الطلب", "الاسم", "الهاتف", "المحافظة", "المنطقة", "العنوان", "المبلغ"];
let b: BranchWork;
let app: ReturnType<typeof createMerchantApp>;
let karrada: number;
let mansour: number;
let owner: Device;
let entry: Device;
let other: Device;
let viewer: Device;
let next = 0;

const store = async (name: string) =>
  (
    await b.must<{ id: number }>(b.cookies.admin, "POST", `/api/merchants/${b.shop}/stores`, {
      ...{ name, branchId: b.najaf.id, address: null },
    })
  ).id;
const hire = async (job: string, storeIds: number[]) => {
  const phone = `0782${String(4_000_000 + next++)}`;
  await owner.must("POST", "owner-code");
  await b.owner.query("delete from login_throttle where key like 'code:%'");
  await owner.must("POST", "team", {
    ...{ fullName: `${job} ${next}`, phone, job, storeIds, onlyOwn: false },
    code: app.codeOf(OWNER),
  });
  return app.join(phone);
};

type Line = [
  reference: string,
  name: string,
  phone: string,
  province: string,
  area: string,
  address: string,
  amount: string,
];
let phones = 0;
const line = (over: Partial<Record<number, string>> = {}): Line => {
  const phone = `0770${String(5_000_000 + phones++)}`;
  const one: Line = ["", "مريم", phone, "البصرة", "العشار", "قرب جامع الرشيد", "45000"];
  return one.map((cell, i) => over[i] ?? cell) as Line;
};
const xlsx = (rows: string[][], headers = HEADERS) =>
  writeXlsxFile(
    [headers, ...rows].map((cells) => cells.map((value) => ({ value, type: String }))),
  ).toBuffer();

const send = (by: Device, payload: Buffer, query = `name=x.xlsx&store=${karrada}`) =>
  b.app.inject({
    ...{ method: "POST", url: `/api/merchant-app/shipment-uploads?${query}`, payload },
    ...{ cookies: by.cookies, headers: { "content-type": "application/octet-stream" } },
  });
const upload = async (by: Device, rows: string[][], headers?: string[]): Promise<Upload> => {
  const res = await send(by, await xlsx(rows, headers));
  if (res.statusCode !== 201) throw new Error(res.body);
  return res.json();
};
const create = (by: Device, id: number, withDoubtful = false) =>
  by.must<{ created: number; left: number }>("POST", `shipment-uploads/${id}/create`, {
    withDoubtful,
  });
const get = (by: Device, id: number) => by.must<Upload>("GET", `shipment-uploads/${id}`);
const shipmentsOf = async (q: string) =>
  (await owner.must<OwnShipmentList>("GET", `shipments?q=${encodeURIComponent(q)}`)).items;

beforeAll(async () => {
  b = await createBranchWork();
  app = createMerchantApp(b);
  karrada = await store("الكرادة");
  mansour = await store("المنصور");
  owner = await app.join(OWNER);
  entry = await hire("order_entry", [karrada]);
  other = await hire("order_entry", [mansour]);
  viewer = await hire("viewer", [karrada]);
});
afterAll(() => b.close());

test("تقتصر معاينة كل فئة على أول مئة سطر وتبقى الأعداد كاملة", async () => {
  const same = line();
  const read = await upload(entry, [
    same,
    ...Array.from({ length: 102 }, () => [line({ 6: "" }), same]).flat(),
  ]);
  expect(read).toMatchObject({ rows: 205, ready: 1, refused: 102, doubtful: 102 });
  expect(read.refusedRows.map(({ line }) => line)).toEqual(
    Array.from({ length: 100 }, (_, i) => 3 + i * 2),
  );
  expect(read.doubtfulRows.map(({ line }) => line)).toEqual(
    Array.from({ length: 100 }, (_, i) => 4 + i * 2),
  );
  expect(read.doubtfulRows.at(-1)).toMatchObject({ name: same[1], phone: same[2] });
});

test("الصحيح يُنشأ، والمرفوض يبقى بسببه ورقم سطره", async () => {
  const good = line({ 0: "A-1" });
  const read = await upload(entry, [good, line({ 2: "0770" }), line({ 6: "" })]);
  expect(read).toMatchObject({ rows: 3, ready: 1, refused: 2, created: 0, missing: [] });
  expect(read.refusedRows.map((row) => row.line)).toEqual([3, 4]);
  expect(read.refusedRows[1]?.text).toContain("المبلغ فارغ");
  expect(await create(entry, read.id)).toEqual({ created: 1, left: 0 });
  const uploaded = "/api/shipments/totals?source=excel";
  expect((await b.must<ShipmentTotals>(b.cookies.admin, "GET", uploaded)).count).toBe(1);

  const [made] = await shipmentsOf("A-1");
  expect(made).toMatchObject({
    ...{ reference: "A-1", recipientName: "مريم", recipientPhone: good[2] },
    ...{ governorate: "basra", areaName: "العشار", storeName: "الكرادة", codAmount: 45_000 },
  });
  // الضغطة الثانية لا تنشئ شيئاً
  expect(await create(entry, read.id)).toEqual({ created: 1, left: 0 });
});

test("يعرض ما فهمه من الجاهز، ويصحح سطراً مرفوضاً في مكانه", async () => {
  const good = line({ 6: "45000" });
  const read = await upload(entry, [good, line({ 2: "0770", 6: "30000" }), line({ 6: "كثير" })]);
  expect(read).toMatchObject({ ready: 1, refused: 2, readyAmount: 45_000 });
  expect(read.readyRows).toEqual([
    {
      ...{ line: 2, name: "مريم", phone: good[2] },
      ...{ governorate: "basra", areaName: "العشار", amount: 45_000 },
    },
  ]);
  const values = read.refusedRows[0]?.values;
  expect(values).toContainEqual({ field: "phone", text: "0770" });

  const fix = (by: Device, at: number, field: string, text: string) =>
    by.call("PATCH", `shipment-uploads/${read.id}/lines/${at}`, { values: { [field]: text } });
  const fixed = (await fix(entry, 3, "phone", "0770 777 8881")).json<Upload>();
  expect(fixed).toMatchObject({ ready: 2, refused: 1, readyAmount: 75_000 });
  // بقي خطأ: يعود بسببه الجديد
  const still = (await fix(entry, 4, "amount", "مئة")).json<Upload>();
  expect(still.refusedRows[0]?.text).toContain("«مئة»");
  // صار مثل سطر قبله
  await fix(entry, 4, "amount", "45000");
  const twin = (await fix(entry, 4, "phone", good[2])).json<Upload>();
  expect(twin).toMatchObject({ ready: 2, doubtful: 1, refused: 0 });
  expect(twin.doubtfulRows[0]?.text).toContain("السطر 2");

  expect((await fix(entry, 99, "phone", "07707778882")).statusCode).toBe(404);
  // ملف متجر آخر لا يُعرف أنه موجود، ومن لا يضيف طلبات لا يصحح
  expect((await fix(other, 3, "phone", "07707778882")).statusCode).toBe(404);
  expect((await fix(viewer, 3, "phone", "07707778882")).statusCode).toBe(403);

  await create(entry, read.id);
  expect((await fix(entry, 3, "phone", "07707778883")).statusCode).toBe(409);
  // والذي لم يُنشأ بعد يُصحح، ولا يمس ما أُنشئ
  const after = (await fix(entry, 4, "phone", "07707778884")).json<Upload>();
  expect(after).toMatchObject({ created: 2, ready: 1, doubtful: 0, refused: 0 });
});

test("ضغطتان معاً تنشئان كل سطر مرة", async () => {
  const { id } = await upload(
    entry,
    Array.from({ length: 12 }, () => line()),
  );
  await Promise.all([create(entry, id), create(owner, id), create(entry, id)]);
  const { rows } = await b.owner.query(
    `select count(*)::int as made from shipments s where recipient_phone in
       (select fields->>'recipientPhone' from shipment_upload_rows where upload_id = $1)`,
    [id],
  );
  expect(rows).toEqual([{ made: 12 }]);
});

test("ملف كبير يُنشأ على دفعات", async () => {
  const { id } = await upload(
    entry,
    Array.from({ length: 130 }, () => line()),
  );
  const before = await get(entry, id);
  expect(before).toMatchObject({ ready: 130, readyAmount: 130 * 45_000 });
  expect(before.readyRows).toHaveLength(10);
  expect(await create(entry, id)).toEqual({ created: 100, left: 30 });
  expect(await get(entry, id)).toMatchObject({ created: 100, ready: 30, readyAmount: 30 * 45_000 });
  expect(await create(entry, id)).toEqual({ created: 130, left: 0 });
});

test("ملف فيه خانة في آخر الورقة يُرد بسببه", async () => {
  const parts = unzipSync(await xlsx([line()]));
  const path = "xl/worksheets/sheet1.xml";
  const sheet = strFromU8(parts[path] ?? new Uint8Array()).replace('r="G2"', 'r="XFD9999"');
  const res = await send(entry, Buffer.from(zipSync({ ...parts, [path]: strToU8(sheet) })));
  expect(res.statusCode).toBe(422);
  expect(res.json().message).toContain("XFD9999");
});

describe("المكرر", () => {
  test("رقم طلب مستعمل يُرفض: في شحنة، وفي سطر قبله. ومتجر آخر أرقامه له", async () => {
    const first = await upload(entry, [line({ 0: "R-1" }), line({ 0: "R-1" })]);
    expect(first.refusedRows).toMatchObject([{ line: 3, text: "رقم الطلب R-1 مستعمل في السطر 2" }]);
    await create(entry, first.id);
    const [made] = await shipmentsOf("R-1");
    const again = await upload(entry, [line({ 0: "R-1" })]);
    expect(again.refusedRows[0]?.text).toBe(`رقم الطلب R-1 مستعمل في الشحنة ${made?.number}`);

    const res = await send(other, await xlsx([line({ 0: "R-1" })]), "name=x.xlsx");
    expect(res.json()).toMatchObject({ ready: 1, refused: 0, storeName: "المنصور" });
  });

  test("الملف نفسه رُفع مرتين ثم أُنشئ من الاثنين: الثاني كله يُسأل عنه", async () => {
    const rows = [line(), line(), line()];
    const first = await upload(entry, rows);
    const second = await upload(owner, rows);
    expect(second).toMatchObject({ ready: 3, doubtful: 0 });
    const made = await Promise.all([create(entry, first.id), create(owner, second.id)]);
    expect(made.map(({ left }) => left)).toEqual([0, 0]);
    const both = [await get(owner, first.id), await get(owner, second.id)];
    expect(both.reduce((sum, { created }) => sum + created, 0)).toBe(3);
    expect(both.reduce((sum, { doubtful }) => sum + doubtful, 0)).toBe(3);

    // قال أنشئها، فلا يُسأل ثانية
    for (const { id } of [first, second]) await create(owner, id, true);
    expect((await shipmentsOf(rows[0]?.[2] ?? "")).length).toBe(2);
  });

  test("سطران متشابهان في الملف، ووافق عليهما: يُنشآن معاً", async () => {
    const same = line();
    const { id, doubtful } = await upload(entry, [same, same]);
    expect(doubtful).toBe(1);
    expect(await create(entry, id, true)).toEqual({ created: 2, left: 0 });
  });

  test("الهاتف والمبلغ نفسهما: لا تُنشأ حتى يقول", async () => {
    const same = line();
    const { id } = await upload(entry, [same]);
    await create(entry, id);
    const again = await upload(entry, [same, line(), line({ 2: same[2], 6: "30000" })]);
    expect(again).toMatchObject({ ready: 2, doubtful: 1, refused: 0 });
    expect(again.doubtfulRows[0]?.text).toMatch(/^الهاتف والمبلغ نفسهما في الشحنة /);
    expect(await create(entry, again.id)).toEqual({ created: 2, left: 0 });
    expect(await create(entry, again.id, true)).toEqual({ created: 3, left: 0 });
    expect((await get(entry, again.id)).doubtfulRows).toEqual([]);
  });

  test("رقم طلب استُعمل بين القراءة والإنشاء: يُرفض وحده", async () => {
    const first = await upload(entry, [line({ 0: "RACE" }), line()]);
    const second = await upload(entry, [line({ 0: "RACE" })]);
    await create(entry, second.id);
    expect(await create(entry, first.id)).toEqual({ created: 1, left: 0 });
    expect((await get(entry, first.id)).refusedRows[0]?.text).toContain("رقم الوصل مستعمل");
  });
});

describe("الأعمدة", () => {
  const strange = ["كود", "تلفون", "وين", "حساب"];
  const cells = ["1", "07705559001", "بغداد - الكرادة", "45"];

  test("ما لم نعرفه يختاره، والمبالغ بالألف إذا وافق", async () => {
    const read = await upload(entry, [cells], strange);
    // عنوان واحد لا يكفي لنعرف صف العناوين، فهو سطر أيضاً
    expect(read.missing).toEqual(["phone", "address", "amount"]);
    expect(read).toMatchObject({ ready: 0, refused: 0, asksThousands: false });
    expect(await create(entry, read.id)).toEqual({ created: 0, left: 0 });

    const columns = [
      { field: "phone", column: 1 },
      { field: "address", column: 2 },
      { field: "amount", column: 3 },
    ];
    const path = `shipment-uploads/${read.id}/columns`;
    const chosen = await entry.must<Upload>("PUT", path, { columns, inThousands: false });
    expect(chosen).toMatchObject({ missing: [], asksThousands: true, ready: 0 });
    const inThousands = await entry.must<Upload>("PUT", path, { columns, inThousands: true });
    expect(inThousands.ready).toBe(1);
    await create(entry, read.id);
    expect((await entry.call("PUT", path, { columns, inThousands: false })).statusCode).toBe(409);
    const [made] = await shipmentsOf("07705559001");
    expect(made).toMatchObject({ codAmount: 45_000, governorate: "baghdad" });
  });

  test("عمود ليس في الملف، وعمودان لحقل", async () => {
    const { id } = await upload(entry, [cells], strange);
    const put = async (columns: object[]) =>
      (await entry.call("PUT", `shipment-uploads/${id}/columns`, { columns, inThousands: false }))
        .statusCode;
    expect(await put([{ field: "phone", column: 9 }])).toBe(422);
    expect(
      await put([
        { field: "phone", column: 1 },
        { field: "phone", column: 2 },
      ]),
    ).toBe(422);
  });

  test("منطقة لا نعرفها تُقبل وتنتظرنا، وبلا سعر", async () => {
    const read = await upload(entry, [line({ 0: "AREA", 4: "حي لا نعرفه" })]);
    expect(read).toMatchObject({ ready: 1, withoutArea: 1 });
    await create(entry, read.id);
    expect(await get(entry, read.id)).toMatchObject({ ready: 0, withoutArea: 0 });
    const { rows } = await b.owner.query(
      "select area_id, area_text, fee from shipments where reference = 'AREA'",
    );
    expect(rows).toEqual([{ area_id: null, area_text: "حي لا نعرفه", fee: null }]);
  });
});

describe("الملف نفسه", () => {
  test("ما لا يُقرأ يعود برسالة", async () => {
    const said = async (file: Buffer) => (await send(entry, file)).json().message;
    expect(await said(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1]))).toContain("قديمة");
    expect(await said(Buffer.from("PK\u0003\u0004 not a zip"))).toContain("لم نستطع فتح الملف");
    expect(await said(await xlsx([]))).toBe("الملف فارغ");
    const long = Array.from({ length: 1001 }, (_, i) => `${i},2`).join("\n");
    expect(await said(Buffer.from(`الهاتف,العنوان\n${long}`))).toContain("1,001 سطر");
  });
  test("المتجر من متاجره، ومن له أكثر من واحد يختاره", async () => {
    const file = await xlsx([line()]);
    const status = async (by: Device, query: string) => (await send(by, file, query)).statusCode;
    expect(await status(entry, `name=x&store=${mansour}`)).toBe(422);
    expect(await status(owner, "name=x")).toBe(422);
    expect(await status(owner, `name=x&store=${mansour}`)).toBe(201);
    expect(await status(entry, "name=x")).toBe(201);
  });
  test("النموذج الذي نعطيه نقرؤه", async () => {
    const res = await entry.call("GET", "shipment-uploads/template");
    const [headers] = await readTableFile(res.rawPayload);
    expect((await upload(entry, [["07705559002"]], headers)).columns).toHaveLength(12);
  });
});

describe("من يراه", () => {
  test("من رفعه وصاحب الحساب، ولا يرفع من لا ينشئ", async () => {
    const { id } = await upload(entry, [line()]);
    const status = async (by: Device, method: "GET" | "POST" = "GET") =>
      method === "GET"
        ? (await by.call("GET", `shipment-uploads/${id}`)).statusCode
        : (await by.call("POST", `shipment-uploads/${id}/create`, { withDoubtful: false }))
            .statusCode;
    expect(await status(owner)).toBe(200);
    expect(await status(other)).toBe(404);
    expect(await status(other, "POST")).toBe(404);
    expect(await status(viewer)).toBe(403);
    expect((await send(viewer, await xlsx([line()]))).statusCode).toBe(403);
    const ids = (await other.must<UploadSummary[]>("GET", "shipment-uploads")).map((u) => u.id);
    expect(ids).not.toContain(id);
  });

  test("المرفوض ينزل بأعمدة ملفه وسببه، ويُرفع بعد تصحيحه", async () => {
    const wrong = line({ 6: "مجاناً" });
    const { id } = await upload(entry, [line(), wrong]);
    const res = await b.app.inject({
      ...{ url: `/api/exports/my-upload?id=${id}&format=xlsx`, cookies: entry.cookies },
    });
    expect(res.statusCode).toBe(200);
    const [headers, refused, ...rest] = await readTableFile(res.rawPayload);
    expect(headers).toEqual([...HEADERS, "سبب الرفض"]);
    expect(refused?.slice(0, 7)).toEqual(wrong);
    expect(rest).toEqual([]);
    const fixed = refused?.with(6, "20000") ?? [];
    expect(await upload(entry, [fixed], headers)).toMatchObject({ ready: 1, refused: 0 });
  });

  test("يُحذف بعد أيام، وشحناته تبقى", async () => {
    const { id } = await upload(entry, [line({ 0: "OLD-FILE" })]);
    await create(entry, id);
    await b.owner.query(
      "update shipment_uploads set created_at = now() - interval '8 days' where id = $1",
      [id],
    );
    await b.app.background.runNow("old_uploads");
    expect((await entry.call("GET", `shipment-uploads/${id}`)).statusCode).toBe(404);
    expect(await shipmentsOf("OLD-FILE")).toHaveLength(1);
  });
});

test("نقل متجر التاجر بعد رفع الملف لا يغيّر فرع الشحنات ضمنياً", async () => {
  const ref = "MOVE-62";
  const file = await upload(entry, [line({ 0: ref })]);
  const move = (branchId: number) =>
    b.must(b.cookies.admin, "PATCH", `/api/stores/${karrada}`, { branchId });
  await move(b.basra.id);
  try {
    const result = await entry.call("POST", `shipment-uploads/${file.id}/create`, {
      withDoubtful: true,
    });
    expect(result.statusCode).toBe(409);
    expect(result.json()).toMatchObject({ code: "origin_changed" });
    expect(await get(entry, file.id)).toMatchObject({ ready: 1, created: 0, refused: 0 });
    expect(await shipmentsOf(ref)).toEqual([]);
  } finally {
    await move(b.najaf.id);
  }
});

test("نقل موظف التاجر لمتجر آخر يحجب ملف متجره السابق عن القائمة والقراءة والإنشاء", async () => {
  const { id } = await upload(entry, [line()]);
  const switchTo = (storeId: number) =>
    b.owner.query(
      "update merchant_member_stores set store_id=$1 where member_id=(select member_id from shipment_uploads where id=$2)",
      [storeId, id],
    );
  expect((await switchTo(mansour)).rowCount).toBe(1);
  try {
    const list = await entry.must<UploadSummary[]>("GET", "shipment-uploads");
    expect(list.some((file) => file.id === id)).toBe(false);
    expect((await entry.call("GET", `shipment-uploads/${id}`)).statusCode).toBe(404);
    expect(
      (await entry.call("POST", `shipment-uploads/${id}/create`, { withDoubtful: false }))
        .statusCode,
    ).toBe(404);
    expect((await get(owner, id)).ready).toBe(1);
  } finally {
    await switchTo(karrada);
  }
});
