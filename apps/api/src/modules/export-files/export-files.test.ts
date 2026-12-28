import { EXPORT_LIMITS, type ExportFile, type ExportRecord } from "@dahab/shared";
import { unzipSync } from "fflate";
import readXlsx from "read-excel-file/node";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import type { Person } from "../../../test/world.ts";
import { expireFiles } from "../../exports/expiry.ts";
import { FolderStore } from "../../lib/file-store.ts";

/** الحالات من قاعدة «تنزيل Excel وPDF من كل مكان»، بأرقامها */
let w: BranchWork;
let admin: string;
let regional: string;
let manager: string;
let supportPerson: Person;
let support: string;

type List<T> = { items: T[] };
const files = async (cookie: string) =>
  (await w.must<List<ExportFile>>(cookie, "GET", "/api/export-files")).items;
const asked = async (cookie: string) =>
  (await w.must<List<ExportRecord>>(cookie, "GET", "/api/export-requests")).items;
const download = (cookie: string, query = "", format = "xlsx") =>
  w.call(cookie, "GET", `/api/exports/shipments?format=${format}${query}`);
const content = (cookie: string, id: number) =>
  w.call(cookie, "GET", `/api/export-files/${id}/content`);
const statusOf = async (cookie: string, method: string, url: string, body?: object) =>
  (await w.call(cookie, method, url, body)).statusCode;

/** ينتظر المجهّز في الخلفية */
async function settled(cookie: string, id: number): Promise<ExportFile> {
  for (let tries = 0; tries < 100; tries++) {
    const file = (await files(cookie)).find((f) => f.id === id);
    if (file && file.state !== "preparing") return file;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error("the file was never prepared");
}
/** ما نزّله من قبل، بلا رسم ملفات بعشرين ألف سطر */
const usedToday = (rows: number, hasPhones = false) =>
  w.owner.query(
    `insert into export_files (user_id, user_name, branch_id, name, query, format, title, filters,
       state, rows, is_counted, has_phones, approver_scope)
     select id, full_name, branch_id, 'shipments', '{}', 'xlsx', 'x', 'x', 'done', $2, true, $3,
       'branch' from users where id = $1`,
    [supportPerson.id, rows, hasPhones],
  );

beforeAll(async () => {
  w = await createBranchWork();
  admin = w.cookies.admin;
  regional = await w.signIn(
    await w.addPerson("region_manager", "region", { regionId: w.south.id }),
  );
  manager = await w.signIn(await w.addPerson("branch_manager", "branch", { branchId: w.najaf.id }));
  supportPerson = await w.addPerson("support", "branch", { branchId: w.najaf.id });
  support = await w.signIn(supportPerson);
  const number = await w.create();
  // نسخ من شحنة واحدة: 6000 في النجف، وفيها 300 متأخرة
  await w.owner.query(
    `create temp table one as select * from shipments where number = '${number}'`,
  );
  await w.owner.query(`
    insert into shipments overriding system value select (jsonb_populate_record(null::shipments, to_jsonb(one) || jsonb_build_object(
      'id', (select max(id) from shipments) + n, 'number', 'TST' || n, 'reference', null,
      'tracking_token', 'token' || n,
      'status_changed_at', case when n <= 300 then now() - interval '9 days' else now() end))).*
    from one, generate_series(1, 6000) n`);
}, 60_000);
beforeEach(() => w.owner.query("truncate export_files, issued_documents"));
afterAll(() => w.close());

test("300 شحنة مفلترة تنزل فوراً كلها، والشاشة تعرض 50", async () => {
  const res = await download(support, "&late=true");
  expect(res.statusCode).toBe(200);
  const [sheet] = await readXlsx(res.rawPayload);
  expect(sheet?.data).toHaveLength(301);
  expect(JSON.stringify(sheet?.data)).toContain("•••");
  // نزل فوراً، فلا يظهر في «ملفاتي»
  expect(await files(support)).toEqual([]);
});

test("ما فوق 5,000 سطر يُجهَّز في الخلفية، ويفتحه صاحبه وحده", async () => {
  const res = await download(support);
  expect(res.statusCode).toBe(202);
  const { fileId, state } = res.json();
  expect(state).toBe("preparing");
  const file = await settled(support, fileId);
  expect(file).toMatchObject({ state: "ready", rows: 6001, title: "الشحنات" });
  const opened = await content(support, fileId);
  expect(opened.statusCode).toBe(200);
  expect((await readXlsx(opened.rawPayload))[0]?.data).toHaveLength(6002);
  // حتى الإدارة ترى السطر في السجل ولا تفتح الملف
  expect((await content(admin, fileId)).statusCode).toBe(404);
  expect((await content(manager, fileId)).statusCode).toBe(404);
});

test("PDF أطول من 2,000 سطر يُرفض ولا يُجهَّز", async () => {
  const res = await download(support, "", "pdf");
  expect(res.statusCode).toBe(422);
  expect(res.json().message).toContain("نزّلها Excel");
  expect(await files(support)).toEqual([]);
});

test("نزّل 15,000 ثم طلب 6,000: يحتاج موافقة مديره", async () => {
  await usedToday(15_000);
  const { fileId } = (await download(support)).json();
  expect(await settled(support, fileId)).toMatchObject({ state: "over_limit", rows: 6001 });
  await w.must(support, "POST", `/api/export-files/${fileId}/ask`);
  expect(await asked(regional)).toEqual([]);
  expect(await asked(manager)).toMatchObject([
    { id: fileId, userName: expect.stringContaining("support"), usedRows: 15_000, place: "النجف" },
  ]);
  await w.must(manager, "POST", `/api/export-requests/${fileId}/approve`);
  const file = await settled(support, fileId);
  expect(file.state).toBe("ready");
  // الموافقة على ملف واحد مدته 24 ساعة، ولا تفتح الحد لغيره
  const hours = (Date.parse(file.expiresAt ?? "") - Date.now()) / 3_600_000;
  expect(hours).toBeGreaterThan(23);
  expect(hours).toBeLessThanOrEqual(24);
  await usedToday(5000);
  const other = await download(support, "&late=true");
  expect(other.json()).toMatchObject({ state: "over_limit" });
});

test("طلبان معاً لا يتجاوزان الحد", async () => {
  await usedToday(19_600);
  const replies = await Promise.all([1, 2].map(() => download(support, "&late=true")));
  expect(replies.map(({ statusCode }) => statusCode).sort()).toEqual([200, 202]);
});

test("الملف الحادي والعشرون في اليوم يحتاج موافقة، ومستندات العمل لا تُحسب", async () => {
  for (let i = 0; i < EXPORT_LIMITS.dayFiles; i++) await usedToday(1);
  expect((await download(support, "&late=true")).statusCode).toBe(202);
  expect(await statusOf(support, "GET", "/api/exports/bags?format=xlsx")).toBe(200);
});

test("الإدارة العامة بلا حد، وما فوق 20,000 يظهر للمدقق", async () => {
  await w.owner.query(
    `insert into export_files (user_id, user_name, name, query, format, title, filters, state, rows,
       is_counted, has_phones, approver_scope)
     select id, full_name, 'shipments', '{}', 'xlsx', 'x', 'x', 'done', 20000, true, false,
       'company' from users where role = 'hq_admin' limit 1`,
  );
  expect((await download(admin, "&late=true")).statusCode).toBe(200);
  const auditor = await w.signIn(await w.addPerson("auditor", "company"));
  const { items } = await w.must<List<ExportRecord>>(auditor, "GET", "/api/downloads?notable=true");
  expect(items).toMatchObject([{ title: "الشحنات", rows: 300, place: "الإدارة العامة" }]);
});

test("لا يوافق أحد لنفسه، وطلب المدير لمدير الإقليم، ثم من فوقه إذا طال", async () => {
  const query = `update export_files set state = 'asked', asked_at = now() - $1::interval`;
  await w.owner.query(
    `insert into export_files (user_id, user_name, region_id, branch_id, name, query, format, title,
       filters, state, rows, is_counted, has_phones, approver_scope)
     select id, full_name, region_id, branch_id, 'shipments', '{}', 'xlsx', 'x', 'x', 'over_limit',
       1, true, false, 'region' from users where role = 'branch_manager'
       and branch_id = $1`,
    [w.najaf.id],
  );
  await w.owner.query(query, ["1 minute"]);
  const [own] = await files(manager);
  expect(await statusOf(manager, "POST", `/api/export-requests/${own?.id}/approve`)).toBe(403);
  expect(await asked(manager)).toEqual([]);
  expect(await asked(regional)).toHaveLength(1);
  expect(await asked(admin)).toEqual([]);
  await w.owner.query(query, ["5 hours"]);
  expect(await asked(admin)).toHaveLength(1);
  await w.must(regional, "POST", `/api/export-requests/${own?.id}/refuse`, { note: "ضيّق التاريخ" });
  expect(await files(manager)).toMatchObject([{ state: "refused", answer: "ضيّق التاريخ" }]);
  expect(await statusOf(admin, "POST", `/api/export-requests/${own?.id}/approve`)).toBe(409);
});

test("مدير فرع آخر لا يرى الطلب ولا يقرر فيه", async () => {
  await usedToday(20_000);
  const { fileId } = (await download(support, "&late=true")).json();
  await w.must(support, "POST", `/api/export-files/${fileId}/ask`);
  const other = await w.signIn(
    await w.addPerson("branch_manager", "branch", { branchId: w.basra.id }),
  );
  expect(await asked(other)).toEqual([]);
  expect(await statusOf(other, "POST", `/api/export-requests/${fileId}/approve`)).toBe(404);
  expect(await statusOf(support, "POST", `/api/export-requests/${fileId}/approve`)).toBe(403);
});

test("الهواتف كاملة بصلاحية وسبب، وتصل إلى المدقق، وحدها 1,000 سطر للجميع", async () => {
  const phones = "&late=true&phonesFor=";
  expect((await download(support, `${phones}x`)).statusCode).toBe(403);
  expect((await download(admin, phones)).statusCode).toBe(422);
  const reason = encodeURIComponent("تبليغ الزبائن بتأخير الطريق");
  const res = await download(admin, `${phones}${reason}`);
  expect(res.statusCode).toBe(200);
  expect(JSON.stringify((await readXlsx(res.rawPayload))[0]?.data)).not.toContain("•");
  for (let i = 0; i < 2; i++) await download(admin, `${phones}${reason}`);
  // 900 نزلت، و300 أخرى تتجاوز الألف
  const over = await download(admin, `${phones}${reason}`);
  expect(over.json()).toMatchObject({ state: "over_limit" });
  await w.must(admin, "POST", `/api/export-files/${over.json().fileId}/ask`);
  const colleague = await w.signIn(await w.addPerson("hq_admin", "company"));
  expect(await asked(admin)).toEqual([]);
  expect(await asked(colleague)).toMatchObject([
    { hasPhones: true, reason: "تبليغ الزبائن بتأخير الطريق" },
  ]);
  const { items } = await w.must<List<ExportRecord>>(admin, "GET", "/api/downloads?notable=true");
  expect(items).toHaveLength(4);
});

test("أُوقف حسابه أو نُقل وملفه جاهز: لا يُفتح", async () => {
  const person = await w.addPerson("support", "branch", { branchId: w.najaf.id });
  const cookie = await w.signIn(person);
  const { fileId } = (await download(cookie)).json();
  await settled(cookie, fileId);
  await w.owner.query("update users set branch_id = $2 where id = $1", [person.id, w.basra.id]);
  expect((await content(cookie, fileId)).statusCode).toBe(403);
  await w.owner.query("update users set is_active = false where id = $1", [person.id]);
  expect((await content(cookie, fileId)).statusCode).toBe(401);
});

test("نُقل قبل أن يُجهَّز ملفه: لا يُجهَّز من فرعه السابق", async () => {
  await w.owner.query(
    `insert into export_files (user_id, user_name, branch_id, name, query, format, title, filters,
       state, is_counted, has_phones, approver_scope)
     select id, full_name, $2, 'shipments', '{}', 'xlsx', 'x', 'x', 'preparing', true, false,
       'branch' from users where id = $1`,
    [supportPerson.id, w.basra.id],
  );
  const [file] = await files(support);
  expect(await settled(support, file?.id ?? 0)).toMatchObject({
    state: "failed",
    answer: expect.stringContaining("تغيّر حسابك"),
  });
});

test("ملفان قيد التجهيز لكل موظف في وقت واحد", async () => {
  await w.owner.query(
    `insert into export_files (user_id, user_name, branch_id, name, query, format, title, filters,
       state, is_counted, has_phones, approver_scope, started_at)
     select id, full_name, branch_id, 'shipments', '{}', 'xlsx', 'x', 'x', 'preparing', true, false,
       'branch', now() from users, generate_series(1, 2) where users.id = $1`,
    [supportPerson.id],
  );
  expect((await download(support)).statusCode).toBe(429);
});

test("بعد مدته يُحذف الملف، والطلب بلا جواب ينتهي بعد 24 ساعة", async () => {
  const { fileId } = (await download(support)).json();
  await settled(support, fileId);
  await usedToday(20_000);
  const over = (await download(support, "&late=true")).json();
  await w.must(support, "POST", `/api/export-files/${over.fileId}/ask`);
  await w.owner.query(
    `update export_files set expires_at = expires_at - interval '7 days',
       asked_at = asked_at - interval '25 hours'`,
  );
  await expireFiles(w.db, new FolderStore(w.filesDir));
  expect((await files(support)).map(({ state }) => state)).toEqual(["expired", "expired"]);
  expect((await content(support, fileId)).statusCode).toBe(410);
});

test("أطول من ملف واحد: أجزاء وورقة مجاميع واحدة في مجلد مضغوط", async () => {
  const { Renderer, splitLong } = await import("../../exports/renderer.ts");
  const { sheet } = await import("../../exports/document.ts");
  const rows = Array.from({ length: 5 }, (_, n) => n + 1);
  const list = sheet(
    "الشحنات",
    [{ label: "المبلغ", kind: "number", value: (n: number) => n, total: true }],
    rows,
  );
  const parts = splitLong({ title: "الشحنات", about: [], sheets: [list] }, 2);
  expect(parts.map(({ name }) => name)).toEqual([
    "1-الشحنات",
    "2-الشحنات",
    "3-الشحنات",
    "المجاميع",
  ]);
  expect(parts.map(({ part }) => part.sheets[0]?.rows.length)).toEqual([2, 2, 1, 2]);
  expect(parts.at(-1)?.part.sheets[0]?.rows).toContainEqual(["مجموع المبلغ", 15]);
  const long = { ...list, rows: Array.from({ length: EXPORT_LIMITS.fileRows + 1 }, () => [1]) };
  const file = await new Renderer().render({ title: "x", about: [], sheets: [long] }, "xlsx");
  expect(file.extension).toBe("zip");
  expect(Object.keys(unzipSync(file.bytes))).toHaveLength(3);
}, 60_000);

test("المستند الرسمي: مسودة قبل اعتماده، ونسخة بعد خروجه الأول", async () => {
  const { id } = await w.must<{ id: number }>(w.cookies.najafStore, "POST", "/api/trips", {
    fromBranchId: w.najaf.id,
    toBranchId: w.basra.id,
    driverId: (await w.addPerson("courier", "branch", { branchId: w.najaf.id })).id,
    vehicle: null,
    expectedAt: new Date(Date.now() + 3_600_000).toISOString(),
    isRelay: false,
  });
  const nameOf = async () => {
    const res = await w.call(admin, "GET", `/api/exports/trip?format=xlsx&id=${id}`);
    return decodeURIComponent(String(res.headers["content-disposition"]));
  };
  expect(await nameOf()).toContain("(مسودة)");
  await w.owner.query("update trips set status = 'on_road', left_at = now() where id = $1", [id]);
  expect(await nameOf()).not.toContain("(");
  expect(await nameOf()).toContain("(نسخة)");
});
