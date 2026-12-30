/** ملف يرفعه موظفنا عن تاجر: يصححه سطراً سطراً، ويكمله زميله، ويبقى في سجل الفرع */
import type { StaffUpload, UploadLines, UploadLog } from "@dahab/shared";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import { createMerchantApp } from "../../../test/merchant-app.ts";
import { deleteOldUploads } from "./shipment-uploads.service.ts";

const HEADERS = "رقم الطلب,الاسم,الهاتف,المحافظة,المنطقة,العنوان,المبلغ";
const FILES = "/api/shipment-uploads";
let b: BranchWork;
/** ثاني موظف في الفرع نفسه */
let colleague: string;
let phones = 0;
const line = (over: Partial<Record<number, string>> = {}) => {
  const phone = `0771${String(6_000_000 + phones++)}`;
  return ["", "مريم", phone, "البصرة", "العشار", "قرب جامع الرشيد", "45000"]
    .map((cell, i) => over[i] ?? cell)
    .join(",");
};
const send = (cookie: string, lines: string[], query = `merchantId=${b.shop2}`) =>
  b.app.inject({
    ...{ method: "POST", url: `${FILES}?name=x.csv&${query}` },
    payload: Buffer.from([HEADERS, ...lines].join("\n")),
    cookies: { dahab_session: cookie },
    headers: { "content-type": "application/octet-stream" },
  });
const upload = async (cookie: string, lines: string[], query?: string): Promise<StaffUpload> => {
  const res = await send(cookie, lines, query);
  if (res.statusCode !== 201) throw new Error(res.body);
  return res.json();
};
const create = (cookie: string, id: number) =>
  b.must<{ created: number; left: number }>(cookie, "POST", `${FILES}/${id}/create`, {
    withDoubtful: false,
  });
const fix = (cookie: string, id: number, at: number, values: object) =>
  b.call(cookie, "PATCH", `${FILES}/${id}/lines/${at}`, { values });
const lines = (cookie: string, id: number, query = "") =>
  b.must<UploadLines>(cookie, "GET", `${FILES}/${id}/lines${query}`);
const log = (cookie: string, query = "") => b.must<UploadLog>(cookie, "GET", `${FILES}${query}`);

beforeAll(async () => {
  b = await createBranchWork();
  colleague = await b.signIn(await b.addPerson("operations", "branch", { branchId: b.najaf.id }));
});
afterAll(() => b.close());

test("يرفعه عن التاجر، فتُنشأ شحناته باسم الموظف وتبقى في السجل", async () => {
  const { najafStore } = b.cookies;
  const read = await upload(najafStore, [line({ 0: "S-1" }), line({ 2: "0770" })]);
  expect(read).toMatchObject({ merchantId: b.shop2, merchantName: "دار الأناقة", storeId: null });
  expect(read).toMatchObject({ rows: 2, ready: 1, refused: 1 });
  expect(await create(najafStore, read.id)).toEqual({ created: 1, left: 0 });
  const [made] = (await lines(najafStore, read.id, "?state=created")).items;
  const shipment = await b.get(made?.number ?? "");
  expect(shipment).toMatchObject({ reference: "S-1", merchantId: b.shop2, codAmount: 45_000 });
  const [first] = (await log(najafStore)).items;
  expect(first).toMatchObject({ id: read.id, created: 1, refused: 1, isByMerchant: false });
  expect(first).toMatchObject({ branchName: b.najaf.name, mayOpen: true });
});

describe("تصحيح السطر في مكانه", () => {
  test("يجد خطأ بعد أول مئة سطر ويستكمل الملف دون إعادة إنشاء السليم", async () => {
    const { najafStore, manager } = b.cookies;
    const sent = await upload(najafStore, [
      line(),
      ...Array.from({ length: 101 }, () => line({ 2: "077" })),
      line({ 6: "" }),
    ]);
    expect(sent.issues).toEqual([
      { field: "phone", count: 101 },
      { field: "amount", count: 1 },
    ]);
    expect(sent.refusedRows).toHaveLength(100);
    const failures = await lines(najafStore, sent.id, "?state=refused&issue=amount");
    expect(failures.items).toMatchObject([{ line: 104, state: "refused" }]);
    expect((await lines(najafStore, sent.id, "?issue=province")).items).toEqual([]);
    expect(await create(najafStore, sent.id)).toEqual({ created: 1, left: 0 });
    const original = await lines(najafStore, sent.id, "?line=2");
    expect(original.items).toMatchObject([{ state: "created", number: expect.any(String) }]);
    const edited = await fix(colleague, sent.id, 104, { amount: "30000" });
    expect(edited.json()).toMatchObject({
      ready: 1,
      created: 1,
      issues: [{ field: "phone", count: 101 }],
    });
    expect((await lines(najafStore, sent.id, "?corrected=true&state=ready")).items).toMatchObject([
      { line: 104 },
    ]);
    expect(await create(colleague, sent.id)).toEqual({ created: 2, left: 0 });
    expect(await create(najafStore, sent.id)).toEqual({ created: 2, left: 0 });
    expect(await lines(najafStore, sent.id, "?line=2")).toEqual(original);
    expect((await lines(najafStore, sent.id, "?corrected=true&state=created")).items).toMatchObject(
      [{ line: 104 }],
    );
    expect((await b.call(manager, "GET", `${FILES}/${sent.id}/lines?line=104`)).statusCode).toBe(
      404,
    );
  });

  test("ما كُتب على الشاشة فوق ما في الملف، والباقي كما هو", async () => {
    const { id } = await upload(b.cookies.najafStore, [line({ 1: "سارة", 6: "" }), line()]);
    const res = await fix(b.cookies.najafStore, id, 2, { amount: "30000" });
    expect(res.json()).toMatchObject({ ready: 2, refused: 0 });
    const [fixed] = (await lines(b.cookies.najafStore, id)).items;
    expect(fixed).toMatchObject({ line: 2, state: "ready", text: null, fixed: ["amount"] });
    expect(fixed?.values).toMatchObject({ name: "سارة", amount: "30000" });
    await create(b.cookies.najafStore, id);
    const [made] = (await lines(b.cookies.najafStore, id)).items;
    expect(await b.get(made?.number ?? "")).toMatchObject({
      ...{ recipientName: "سارة", codAmount: 30_000 },
    });
  });

  test("خطأ جديد يرفضه، وتصحيح رقم مكرر يحرر السطر الذي بعده", async () => {
    const { id } = await upload(b.cookies.najafStore, [line({ 0: "S-7" }), line({ 0: "S-7" })]);
    const wrong = await fix(b.cookies.najafStore, id, 2, { phone: "123" });
    expect(wrong.json()).toMatchObject({ ready: 1, refused: 1 });
    const right = await fix(b.cookies.najafStore, id, 2, {
      phone: "07709998877",
      reference: "S-8",
    });
    expect(right.json()).toMatchObject({ ready: 2, refused: 0 });
  });

  test("ما أُنشئت شحنته لا يُصحح هنا، وسطر ليس في الملف", async () => {
    const { id } = await upload(b.cookies.najafStore, [line()]);
    await create(b.cookies.najafStore, id);
    expect((await fix(b.cookies.najafStore, id, 2, { amount: "1000" })).statusCode).toBe(409);
    expect((await fix(b.cookies.najafStore, id, 9, { amount: "1000" })).statusCode).toBe(404);
  });

  test("يصحح سطراً وزميله ينشئ الملف: لا تُنشأ بنصف تصحيح ولا مرتين", async () => {
    const { id } = await upload(b.cookies.najafStore, [line({ 0: "S-20" })]);
    const [fixed] = await Promise.all([
      fix(b.cookies.najafStore, id, 2, { amount: "31000", reference: "S-21" }),
      create(colleague, id),
    ]);
    await create(colleague, id);
    const { rows } = await b.owner.query<{ reference: string; amount: number }>(
      "select reference, cod_amount::int as amount from shipments where reference in ('S-20','S-21')",
    );
    const asWas = { reference: "S-20", amount: 45_000 };
    const asFixed = { reference: "S-21", amount: 31_000 };
    expect(rows).toEqual([fixed.statusCode === 200 ? asFixed : asWas]);
  });
});

describe("من يرفع ومن يرى", () => {
  test("زميله في الفرع يكمله، والفرع الآخر لا يراه، ومن لا يضيف شحنات لا يرفع", async () => {
    const { najafStore, manager, witness } = b.cookies;
    const { id } = await upload(najafStore, [line()]);
    expect(await create(colleague, id)).toEqual({ created: 1, left: 0 });
    expect((await b.call(manager, "GET", `${FILES}/${id}`)).statusCode).toBe(404);
    expect((await fix(manager, id, 2, { amount: "1000" })).statusCode).toBe(404);
    expect((await log(manager)).items.map((file) => file.id)).not.toContain(id);
    expect((await send(witness, [line()])).statusCode).toBe(403);
    expect((await b.call(witness, "GET", FILES)).statusCode).toBe(403);
  });

  test("تاجر فرع آخر، وتاجر متوقف، ومتجر يُسأل عنه إذا كان أكثر من واحد", async () => {
    expect((await send(b.cookies.manager, [line()])).statusCode).toBe(422);
    const addStore = (name: string, branch: { id: number }) =>
      b.must<{ id: number }>(b.cookies.admin, "POST", `/api/merchants/${b.shop}/stores`, {
        ...{ name, branchId: branch.id, address: null },
      });
    const here = await addStore("الكرادة", b.najaf);
    const there = await addStore("المعقل", b.basra);
    const of = (store: { id: number } | null) =>
      `merchantId=${b.shop}${store ? `&store=${store.id}` : ""}`;
    const asked = await send(b.cookies.najafStore, [line()], of(null));
    expect(asked.json()).toMatchObject({ fields: { store: "اختر المتجر" } });
    const other = await send(b.cookies.najafStore, [line()], of(there));
    expect(other.statusCode).toBe(422);
    expect(other.json().fields.store).toContain("فرع آخر");
    expect(await upload(b.cookies.najafStore, [line()], of(here))).toMatchObject({
      storeName: "الكرادة",
    });
    const stop = (isActive: boolean) =>
      b.owner.query("update merchants set is_active = $1 where id = $2", [isActive, b.shop2]);
    await stop(false);
    expect((await send(b.cookies.najafStore, [line()])).statusCode).toBe(422);
    await stop(true);
  });

  test("ملف التاجر في السجل بأعداده، وأسطره له وحده. وملفنا لا يظهر في تطبيقه", async () => {
    const ours = await upload(b.cookies.najafStore, [line()]);
    const owner = await createMerchantApp(b).join("07802222222");
    const res = await b.app.inject({
      ...{ method: "POST", url: "/api/merchant-app/shipment-uploads?name=his.csv" },
      payload: Buffer.from([HEADERS, line(), line({ 6: "" })].join("\n")),
      ...{ cookies: owner.cookies, headers: { "content-type": "application/octet-stream" } },
    });
    const { id } = res.json();
    const [first] = (await log(b.cookies.najafStore, `?merchantId=${b.shop2}`)).items;
    expect(first).toMatchObject({ id, ready: 1, refused: 1, isByMerchant: true, mayOpen: false });
    expect((await b.call(b.cookies.najafStore, "GET", `${FILES}/${id}`)).statusCode).toBe(404);
    const his = await owner.must<{ id: number }[]>("GET", "shipment-uploads");
    expect(his.map((file) => file.id)).toEqual([id]);
    const own = await owner.must<{ items: object[] }>("GET", `shipment-uploads/${id}/lines`);
    expect(own.items).toHaveLength(2);
    for (const item of own.items) expect(item).not.toHaveProperty("lineVersion");
    expect((await owner.call("GET", `shipment-uploads/${ours.id}`)).statusCode).toBe(404);
  });
});

test("بعد أيام تُحذف أسطره ويبقى في السجل بأعداده", async () => {
  const { id } = await upload(b.cookies.najafStore, [line(), line({ 6: "" })]);
  await create(b.cookies.najafStore, id);
  await b.owner.query(
    "update shipment_uploads set created_at = now() - interval '40 days' where id = $1",
    [id],
  );
  await deleteOldUploads(b.db);
  const { rows } = await b.owner.query(
    "select count(*)::int as left from shipment_upload_rows where upload_id = $1",
    [id],
  );
  expect(rows).toEqual([{ left: 0 }]);
  const found = (await log(b.cookies.najafStore)).items.find((file) => file.id === id);
  expect(found).toMatchObject({ rows: 2, created: 1, refused: 1, mayOpen: false });
  expect((await b.call(b.cookies.najafStore, "GET", `${FILES}/${id}`)).statusCode).toBe(404);
});

test("نقل المتجر بعد الرفع يوقف الإنشاء قبل اعتماد المشتبه فيه ويحفظ الملف في فرعه", async () => {
  const { admin, najafStore, manager } = b.cookies;
  const { id: storeId } = await b.must<{ id: number }>(
    admin,
    "POST",
    `/api/merchants/${b.shop}/stores`,
    {
      name: "متجر ينتقل بعد رفع الملف",
      branchId: b.najaf.id,
      address: null,
    },
  );
  const query = `merchantId=${b.shop}&store=${storeId}`;
  const references = ["S-62-A", "S-62-B"];
  const rows = references.map((reference) => line({ 0: reference, 2: "07719876543" }));
  const original = await upload(admin, rows, query);
  const counts = { rows: 2, ready: 1, doubtful: 1, created: 0, refused: 0 };
  expect(original).toMatchObject({ ...counts, storeId, readyAmount: 45_000 });
  const before = await lines(admin, original.id);
  const oldFile = `${FILES}/${original.id}`;
  await b.must(admin, "PATCH", `/api/stores/${storeId}`, { branchId: b.basra.id });

  // موظف الفرع السابق لا يرى المنشأ الجديد، والإدارة لا تعتمده ضمنياً.
  const denied = await b.call(najafStore, "POST", `${oldFile}/create`, { withDoubtful: true });
  expect(denied.statusCode).toBe(422);
  expect(denied.json()).toMatchObject({ code: "invalid" });
  for (const withDoubtful of [false, true]) {
    const mismatch = await b.call(admin, "POST", `${oldFile}/create`, { withDoubtful });
    expect(mismatch.statusCode).toBe(409);
    expect(mismatch.json()).toMatchObject({ code: "origin_changed" });
    expect(await lines(admin, original.id)).toEqual(before);
  }
  expect(await b.must<StaffUpload>(admin, "GET", oldFile)).toMatchObject({
    ...counts,
    storeId,
    readyAmount: 45_000,
  });
  const record = (await log(najafStore)).items.find((file) => file.id === original.id);
  expect(record).toMatchObject({ ...counts, branchName: b.najaf.name });
  expect((await b.call(manager, "GET", oldFile)).statusCode).toBe(404);
  const origins = async () =>
    (
      await b.owner.query<{ origin: number }>(
        "select origin_branch_id as origin from shipments where reference = any($1::text[])",
        [references],
      )
    ).rows;
  expect(await origins()).toEqual([]);

  // بعد مراجعة المنشأ ورفع الملف من جديد، تستعمل الوصولات نفسها مرة واحدة فقط.
  const reviewed = await upload(admin, rows, query);
  expect(
    await b.must(admin, "POST", `${FILES}/${reviewed.id}/create`, { withDoubtful: true }),
  ).toEqual({
    created: 2,
    left: 0,
  });
  expect(await origins()).toEqual([{ origin: b.basra.id }, { origin: b.basra.id }]);
});

test("كاتب الملف بلا صلاحية قراءة صف الشحنة لا يبدأ إنشاء الدفعة", async () => {
  const file = await upload(b.cookies.najafStore, [line()]);
  await b.owner.query(`insert into roles (key,label,hint,permissions,grants,requires_mfa)
 select 'upload_writer','كاتب ملفات',hint,array_remove(permissions,'shipments.read'),grants,requires_mfa
 from roles where key='data_entry';
 insert into role_scopes(role,scope) values ('upload_writer','branch')`);
  const cookie = await b.signIn(
    await b.addPerson("upload_writer", "branch", { branchId: b.najaf.id }),
  );
  const result = await b.call(cookie, "POST", `${FILES}/${file.id}/create`, { withDoubtful: true });
  expect(result.statusCode).toBe(403);
});

test("نقل المتجر بين اختياره ورفع الملف لا يحفظ ملفاً في فرع لم يحدده الموظف", async () => {
  const { admin, najafStore } = b.cookies;
  const { id } = await b.must<{ id: number }>(admin, "POST", `/api/merchants/${b.shop}/stores`, {
    name: "متجر ينتقل قبل الرفع",
    branchId: b.najaf.id,
    address: null,
  });
  const selected = `merchantId=${b.shop}&store=${id}`;
  const expected = (branchId: number) => `${selected}&expectedOriginBranchId=${branchId}`;
  const rows = [line({ 0: "S-63" })];
  await b.must(admin, "PATCH", `/api/stores/${id}`, { branchId: b.basra.id });
  const mismatch = await send(admin, rows, expected(b.najaf.id));
  expect(mismatch.statusCode).toBe(409);
  expect(mismatch.json()).toMatchObject({ code: "origin_changed" });

  // فحص النطاق يسبق المطابقة، فلا يكشف الفرع الجديد لمن كان يرفع من الفرع القديم.
  const outside = await send(najafStore, rows, selected);
  expect(outside.statusCode).toBe(422);
  for (const branch of [b.najaf, b.basra]) {
    const denied = await send(najafStore, rows, expected(branch.id));
    expect(denied.statusCode).toBe(422);
    expect(denied.json()).toEqual(outside.json());
  }
  const invalid = await send(admin, rows, expected(0));
  expect(invalid.statusCode).toBe(422);
  expect(invalid.json()).toMatchObject({ fields: { expectedOriginBranchId: expect.any(String) } });
  const saved = async () =>
    (
      await b.owner.query<{ origin: number }>(
        "select branch_id as origin from shipment_uploads where store_id = $1",
        [id],
      )
    ).rows;
  expect(await saved()).toEqual([]);
  expect(await upload(admin, rows, expected(b.basra.id))).toMatchObject({ storeId: id, ready: 1 });
  expect(await saved()).toEqual([{ origin: b.basra.id }]);
});

test("يراجع منشأ التاجر بلا متجر ويبقى رفع الموظف القديم بلا توقع صالحاً", async () => {
  const query = `merchantId=${b.shop2}`;
  const rows = [line()];
  const mismatch = await send(
    b.cookies.admin,
    rows,
    `${query}&expectedOriginBranchId=${b.basra.id}`,
  );
  expect(mismatch.statusCode).toBe(409);
  expect(mismatch.json()).toMatchObject({ code: "origin_changed" });
  expect(await upload(b.cookies.admin, rows, query)).toMatchObject({ storeId: null, ready: 1 });
});

test("تبدّل الموظف بين دفعتين يوقف الإنشاء قبل اعتماد المتشابهة", async () => {
  const file = await upload(b.cookies.najafStore, [line()]);
  const { user } = await b.must<{ user: { id: string } }>(colleague, "GET", "/api/auth/me");
  const body = { expectedUserId: user.id, withDoubtful: true };
  const path = `${FILES}/${file.id}/create`;
  const wrong = await b.call(b.cookies.najafStore, "POST", path, body);
  expect(wrong.statusCode).toBe(409);
  expect(wrong.json()).toMatchObject({ code: "work_changed" });
  expect(await b.must(colleague, "POST", path, body)).toEqual({ created: 1, left: 0 });
});

test("تعديل عنوان سطر مشتبه فيه يبطل موافقة قديمة ولو لم تتغير الأعداد", async () => {
  const cookie = b.cookies.najafStore;
  const same = line();
  const file = await upload(cookie, [same, same]);
  const counts = { ready: 1, doubtful: 1, created: 0, refused: 0 };
  expect(file).toMatchObject(counts);
  expect(file.reviewVersion).toMatch(/^[0-9a-f]{64}$/);
  const path = `${FILES}/${file.id}`;
  const get = () => b.must<StaffUpload>(cookie, "GET", path);
  expect((await get()).reviewVersion).toBe(file.reviewVersion);
  const address = "قرب مكتبة النجف";
  const edit = await fix(colleague, file.id, 3, { address });
  expect(edit.statusCode).toBe(200);
  const changed = edit.json<StaffUpload>();
  expect(changed).toMatchObject(counts);
  expect(changed.reviewVersion).not.toBe(file.reviewVersion);
  const approve = (expectedReviewVersion: string) =>
    b.call(cookie, "POST", `${path}/create`, { withDoubtful: true, expectedReviewVersion });
  const refused = await approve(file.reviewVersion);
  expect(refused.statusCode).toBe(409);
  expect(refused.json()).toMatchObject({ code: "review_changed" });
  expect(await get()).toMatchObject({ ...counts, reviewVersion: changed.reviewVersion });
  expect((await lines(cookie, file.id)).items).toMatchObject([
    { line: 2, state: "ready", number: null },
    { line: 3, state: "doubtful", number: null, values: { address } },
  ]);
  expect((await approve(changed.reviewVersion)).json()).toEqual({ created: 2, left: 0 });
  const [made] = (await lines(cookie, file.id, "?line=3")).items;
  expect(await b.get(made?.number ?? "")).toMatchObject({ address });
});

test("تغيير تعيين الأعمدة يبطل المراجعة حتى عند تطابق محتوى العمودين", async () => {
  const cookie = b.cookies.najafStore;
  const same = line({ 1: "شارع السوق", 5: "شارع السوق" });
  const file = await upload(cookie, [same, same]);
  const columns = file.columns.map(({ field, column }) => ({
    field,
    column: field === "name" ? 5 : field === "address" ? 1 : column,
  }));
  const path = `${FILES}/${file.id}`;
  const changed = await b.must<StaffUpload>(colleague, "PUT", `${path}/columns`, {
    columns,
    inThousands: file.inThousands,
  });
  expect(changed).toMatchObject({ ready: 1, doubtful: 1 });
  expect(changed.reviewVersion).not.toBe(file.reviewVersion);
  const result = await b.call(cookie, "POST", `${path}/create`, {
    withDoubtful: true,
    expectedReviewVersion: file.reviewVersion,
  });
  expect(result.statusCode).toBe(409);
  expect(result.json()).toMatchObject({ code: "review_changed" });
  expect(await create(cookie, file.id)).toEqual({ created: 1, left: 0 });
});

const staffId = async (cookie: string) =>
  (await b.must<{ user: { id: string } }>(cookie, "GET", "/api/auth/me")).user.id;

test("يحفظ تصحيح سطر بعد تعديل سطر آخر ويرفض الكتابة فوق تصحيح أحدث للسطر نفسه", async () => {
  const cookie = b.cookies.najafStore;
  const expectedUserId = await staffId(cookie);
  const file = await upload(cookie, [line(), line()]);
  const [first, second] = (await lines(cookie, file.id)).items;
  if (!first || !second) throw new Error("missing rows");
  expect(first.lineVersion).toMatch(/^[a-f0-9]{64}$/);
  const path = `${FILES}/${file.id}/lines/2`;
  const body = {
    expectedUserId,
    expectedLineVersion: first.lineVersion,
    values: { amount: "38000" },
  };
  const switched = await b.call(colleague, "PATCH", path, body);
  expect(switched.statusCode).toBe(409);
  expect(switched.json()).toMatchObject({ code: "work_changed" });
  expect((await fix(colleague, file.id, 3, { name: "عبير" })).statusCode).toBe(200);
  const [same, edited] = (await lines(cookie, file.id)).items;
  expect(same?.lineVersion).toBe(first.lineVersion);
  expect(edited?.lineVersion).not.toBe(second.lineVersion);
  expect((await b.call(cookie, "PATCH", path, body)).statusCode).toBe(200);
  const stale = await b.call(cookie, "PATCH", path, { ...body, values: { amount: "49000" } });
  expect(stale.statusCode).toBe(409);
  expect(stale.json()).toMatchObject({ code: "review_changed" });
  expect((await lines(cookie, file.id)).items).toMatchObject([
    { values: { amount: "38000" } },
    { values: { name: "عبير" } },
  ]);
});

test("لا يُحفظ تصحيحان متزامنان لنسخة السطر نفسها", async () => {
  const cookie = b.cookies.najafStore;
  const file = await upload(cookie, [line()]);
  const [row] = (await lines(cookie, file.id)).items;
  if (!row) throw new Error("missing row");
  const edit = (who: string, amount: string) =>
    b.call(who, "PATCH", `${FILES}/${file.id}/lines/2`, {
      expectedLineVersion: row.lineVersion,
      values: { amount },
    });
  const [one, two] = await Promise.all([edit(cookie, "23000"), edit(colleague, "27000")]);
  expect([one.statusCode, two.statusCode].sort()).toEqual([200, 409]);
  expect((one.statusCode === 409 ? one : two).json()).toMatchObject({ code: "review_changed" });
  const [saved] = (await lines(cookie, file.id)).items;
  expect(saved?.values.amount).toBe(one.statusCode === 200 ? "23000" : "27000");
});

test("تغيير الأعمدة يتحقق من حساب المراجع ونسخة الملف ويبطل نموذج السطر القديم", async () => {
  const cookie = b.cookies.najafStore;
  const file = await upload(cookie, [line(), line()]);
  const path = `${FILES}/${file.id}`;
  const columns = file.columns.map(({ field, column }) => ({
    field,
    column: field === "address" ? 1 : field === "name" ? 5 : column,
  }));
  const body = {
    columns,
    inThousands: false,
    expectedUserId: await staffId(cookie),
    expectedReviewVersion: file.reviewVersion,
  };
  const put = (who: string, values = body) => b.call(who, "PUT", `${path}/columns`, values);
  const switched = await put(colleague);
  expect(switched.statusCode).toBe(409);
  expect(switched.json()).toMatchObject({ code: "work_changed" });
  const edited = (await fix(colleague, file.id, 3, { amount: "40000" })).json<StaffUpload>();
  const stale = await put(cookie);
  expect(stale.statusCode).toBe(409);
  expect(stale.json()).toMatchObject({ code: "review_changed" });
  const [before] = (await lines(cookie, file.id)).items;
  if (!before) throw new Error("missing row");
  expect(
    (await put(cookie, { ...body, expectedReviewVersion: edited.reviewVersion })).statusCode,
  ).toBe(200);
  const after = await lines(cookie, file.id);
  expect(after.items[0]?.lineVersion).not.toBe(before.lineVersion);
  const patch = await b.call(cookie, "PATCH", `${path}/lines/2`, {
    expectedLineVersion: before.lineVersion,
    expectedUserId: body.expectedUserId,
    values: { address: "المنصور" },
  });
  expect(patch.statusCode).toBe(409);
  expect(patch.json()).toMatchObject({ code: "review_changed" });
  expect(await lines(cookie, file.id)).toEqual(after);
});
