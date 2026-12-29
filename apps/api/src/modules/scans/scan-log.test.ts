import type { ScanRefusals, ScanRow } from "@dahab/shared";
import readXlsx from "read-excel-file/node";
import { afterAll, beforeAll, expect, test } from "vitest";
import { type BranchWork, createBranchWork, inDays } from "../../../test/branch-work.ts";

let w: BranchWork;
let store: string;
let ok: string;
let foreign: string;
beforeAll(async () => {
  w = await createBranchWork();
  ({ store } = w.cookies);
  ok = await w.stored();
  foreign = await w.stored({}, w.najaf);
  // عملان معاً: جرد فيه مقبولة ومكررة ومجهولة، وخروج فيه مرفوضة
  const counting = await w.openSession(store, "stocktake");
  for (const code of [ok, ok, "لا-أعرفه"]) await w.scan(store, counting, code);
  const going = await w.openSession(store, "go_out", { courierId: w.people.courier.id });
  await w.scan(store, going, foreign, { typedReason: "الملصق ممزق" });
});
afterAll(() => w.close());

interface Listed {
  items: ScanRow[];
  nextCursor: number | null;
}
const query = (over: object = {}, branch: { id: number } = w.basra) =>
  new URLSearchParams({
    ...{ branchId: String(branch.id), from: "today", to: "today", ...over },
  }).toString();
const list = (over?: object) => w.must<Listed>(store, "GET", `/api/scans?${query(over)}`);
const refusals = (over?: object) =>
  w.must<ScanRefusals>(store, "GET", `/api/scan-refusals?${query(over)}`);

test("مسحات الفرع من كل أعماله معاً، والأحدث أولاً، ومن مسحها وعلى ماذا", async () => {
  const { items } = await list();
  expect(items.map(({ code }) => code)).toEqual([foreign, "لا-أعرفه", ok, ok]);
  expect(items[0]).toMatchObject({
    kind: "go_out",
    subject: expect.any(String),
    actorName: expect.any(String),
    typedReason: "الملصق ممزق",
    shipmentNumber: foreign,
  });
  expect(items[1]).toMatchObject({ kind: "stocktake", shipmentNumber: null });
});

test("المراقبة تأخذ ما جاء بعد آخر ما رأته وحده", async () => {
  const { items } = await list();
  const seen = items[1]?.id ?? 0;
  expect((await list({ after: seen })).items.map(({ code }) => code)).toEqual([foreign]);
  expect((await list({ after: items[0]?.id ?? 0 })).items).toEqual([]);
});

test("النسبة من المقبول والمرفوض، والمكررة لا تُحسب، وكل رقم يفتح مسحاته", async () => {
  const { outcomes, reasons } = await refusals();
  expect(outcomes).toEqual({ accepted: 1, refused: 2, repeated: 1, asked: 0 });
  expect(reasons.map(({ count }) => count)).toEqual([1, 1]);
  for (const { reason, count } of reasons) {
    const opened = await list({ reason });
    expect(opened.items).toHaveLength(count);
    expect(opened.items.every((scan) => scan.reason === reason)).toBe(true);
  }
  for (const [outcome, count] of Object.entries(outcomes)) {
    expect((await list({ outcome })).items, outcome).toHaveLength(count);
  }
});

test("كل يوم بأيامه، ولا يُطلب أكثر مما يُحفظ", async () => {
  await w.owner.query("update scans set at = at - interval '3 days' where code = $1", [foreign]);
  await w.owner.query("update scan_sessions set created_at = created_at - interval '4 days'");
  try {
    expect((await refusals()).outcomes.refused).toBe(1);
    const all = await refusals({ from: "today-6" });
    expect(all.outcomes.refused).toBe(2);
    expect((await list({ from: "today-3", to: "today-3" })).items).toHaveLength(1);
    // انتهى قبل هذه الأيام، فلا يُبحث فيه
    await w.owner.query("update scan_sessions set closed_at = now() - interval '2 days'");
    expect((await list()).items).toEqual([]);
  } finally {
    await w.owner.query("update scan_sessions set closed_at = null");
  }
  const days = (from: string, to: string) =>
    w.call(store, "GET", `/api/scan-refusals?${query({ from, to })}`);
  expect((await days("today-90", "today")).statusCode).toBe(422);
  expect((await days(inDays(1), "today")).statusCode).toBe(422);
});

test("فرع آخر لا يقرأ مسحات هذا الفرع، ولا المندوب", async () => {
  for (const path of ["scans", "scan-refusals"]) {
    const url = `/api/${path}?${query()}`;
    expect((await w.call(w.cookies.mosulManager, "GET", url)).statusCode, path).toBe(404);
    expect((await w.call(w.cookies.courier, "GET", url)).statusCode, path).toBe(403);
  }
});

test("ثلاث حالات رفض لنفس الرمز عبر أعمال الفرع تفتح محاولاته وحدها ضمن الأيام المختارة", async () => {
  const code = "777000111";
  const first = await w.openSession(store, "receive");
  const second = await w.openSession(store, "stocktake");
  // المكررة والمقبولة تُعرض في السجل، ولا تجعل رقم الشحنة ضمن تكرار الرفض.
  await w.scan(store, second, ok);
  await w.scan(store, second, ok);
  await w.scan(store, first, code);
  await w.scan(store, second, code);
  expect((await refusals()).recurring).toEqual([]);
  const { scan } = await w.scan(store, first, code);
  const report = await refusals();
  expect(report.recurring).toEqual([{ code, count: 3, lastAt: scan.at }]);
  expect(report.hasMoreCodes).toBe(false);
  expect((await refusals({ codePage: 2 })).recurring).toEqual([]);
  const opened = await list({ code, outcome: "refused" });
  expect(opened.items.map((row) => row.code)).toEqual([code, code, code]);
  await w.owner.query("update scans set at = at - interval '1 day' where id = $1", [scan.id]);
  expect((await refusals()).recurring).toEqual([]);
  expect((await refusals({ from: "today-1" })).recurring).toMatchObject([{ code, count: 3 }]);
});

test("العمل غير الموجود في النطاق لا يعرض مسحات، والفترة الفارغة بلا رفض", async () => {
  const outside = await w.openSession(w.cookies.najafStore, "receive", {}, w.najaf);
  await w.scan(w.cookies.najafStore, outside, "N55");
  expect(await list({ sessionId: outside })).toEqual({ items: [], nextCursor: null });
  expect((await w.call(store, "GET", `/api/scan-sessions/${outside}`)).statusCode).toBe(404);
  expect(
    (await w.call(store, "GET", `/api/exports/scan-session?format=xlsx&id=${outside}`)).statusCode,
  ).toBe(404);
  expect(await refusals({ from: "today-60", to: "today-59" })).toEqual({
    outcomes: { accepted: 0, refused: 0, repeated: 0, asked: 0 },
    reasons: [],
    recurring: [],
    hasMoreCodes: false,
  });
});

test("يتطابق البحث بالأرقام العربية والمسافات مع السجل وملف المسحات ويمرّ المؤشر دون تكرار", async () => {
  const sessionId = await w.openSession(store, "receive");
  const code = "a b ٥۵";
  const first = await w.scan(store, sessionId, code);
  await w.scan(store, sessionId, "AB550");
  const last = await w.scan(store, sessionId, "AB55");
  const filters = { code, sessionId };
  expect((await list(filters)).items.map((row) => row.id)).toEqual([last.scan.id, first.scan.id]);
  expect((await list({ ...filters, cursor: last.scan.id })).items.map((row) => row.id)).toEqual([
    first.scan.id,
  ]);
  const file = await w.call(store, "GET", `/api/exports/scans?format=xlsx&${query(filters)}`);
  expect(file.statusCode).toBe(200);
  const [sheet] = await readXlsx(file.rawPayload);
  expect(sheet?.data.filter((row) => row[1] === "AB55")).toHaveLength(2);
  expect(sheet?.data.flat()).not.toContain("AB550");
});
