/** المناطق والأسعار من Excel: الفحص لا يحفظ، والحفظ كله أو لا شيء، وبقواعد الشاشة نفسها */
import { type Area, type Price, type SetupResult, setupTemplate } from "@dahab/shared";
import { afterAll, beforeAll, expect, test } from "vitest";
import writeXlsxFile from "write-excel-file/node";
import { createBranchWork } from "../../../test/branch-work.ts";
import { ORIGIN } from "../../../test/world.ts";

let w: Awaited<ReturnType<typeof createBranchWork>>;
beforeAll(async () => {
  w = await createBranchWork();
});
afterAll(() => w.close());

const send = (path: string, payload: Buffer, by = w.cookies.admin) =>
  w.app.inject({
    ...{ method: "PUT", url: `/api/${path}`, payload, cookies: { dahab_session: by } },
    headers: { origin: ORIGIN, "content-type": "application/octet-stream" },
  });
const fileOf = (kind: "areas" | "prices", rows: string[][]) =>
  writeXlsxFile(
    [setupTemplate(kind).headers, ...rows].map((cells) =>
      cells.map((value) => ({ value, type: String })),
    ),
  ).toBuffer();
const put = async (kind: "areas" | "prices", rows: string[][], query = "") => {
  const res = await send(`${kind}/file?${query}`, await fileOf(kind, rows));
  expect(res.statusCode, res.body).toBe(200);
  return res.json<SetupResult>();
};
const areas = () => w.must<Area[]>(w.cookies.admin, "GET", "/api/areas");
const prices = () => w.must<Price[]>(w.cookies.admin, "GET", "/api/prices");
const CENTER = "مركز المحافظة";
const ON = "نوصل لها";

test("الفحص يعدّ ما سيتغير ولا يحفظه، ثم يُحفظ", async () => {
  const rows = [
    ["البصرة", "العشار", CENTER, "البصرة", ON],
    ["البصرة", "الزبير", CENTER, "فرع الموصل", ""],
    ["النجف", "حي السعد", "المركز", "النجف", ""],
  ];
  const before = await areas();
  const counted = { added: 1, changed: 1, same: 1, refused: 0 };
  expect(await put("areas", rows)).toMatchObject({ ...counted, isSaved: false });
  expect(await areas()).toEqual(before);

  expect(await put("areas", rows, "save=true")).toMatchObject({ ...counted, isSaved: true });
  const after = await areas();
  expect(after).toHaveLength(before.length + 1);
  expect(after.find(({ name }) => name === "الزبير")?.branchId).toBe(w.mosul.id);
  expect(await put("areas", rows)).toMatchObject({ added: 0, changed: 0, same: 3 });
});

test("سطر واحد مرفوض يوقف الملف كله، وتظهر الأسباب كلها بأرقام أسطرها", async () => {
  const result = await put(
    "areas",
    [
      ["النجف", "حي الأنصار", CENTER, "النجف", ""],
      ["النجف", "حي الغدير", CENTER, "المريخ", ""],
      ["النجف", "حي الانصار", CENTER, "النجف", ""],
      ["باريس", "حي", CENTER, "النجف", ""],
      ["النجف", "حي الجامعة", CENTER, "النجف", "متوقفة"],
    ],
    "save=true",
  );
  expect(result).toMatchObject({ isSaved: false, added: 1, refused: 4 });
  expect(result.problems.map(({ line }) => line)).toEqual([3, 4, 5, 6]);
  expect(result.problems[0]?.problem).toBe("لا يوجد فرع اسمه «المريخ»");
  expect(result.problems[1]?.problem).toBe("مكرر في السطر 2");
  expect((await areas()).some(({ name }) => name === "حي الأنصار")).toBe(false);
});

test("رفع السعر بلا إشعار يُرفض من الملف كما يُرفض من الشاشة", async () => {
  const raise = [["البصرة", CENTER, "كل الفروع", "6,000"]];
  const refused = await put("prices", raise, "save=true");
  expect(refused.problems[0]?.problem).toMatch(/إشعار التجار/);

  const later = new Date(Date.now() + 20 * 86_400_000).toISOString();
  const query = `save=true&effectiveFrom=${encodeURIComponent(later)}`;
  expect(await put("prices", raise, query)).toMatchObject({ isSaved: true, changed: 1 });
  expect((await prices()).filter(({ governorate }) => governorate === "basra")).toHaveLength(2);
});

test("كل سعر يتغير يظهر قديمه وجديده، والأكبر فرقاً أولاً", async () => {
  const rows = [
    ["البصرة", CENTER, "", "4500"],
    ["النجف", "أطراف المحافظة", "", "500"],
    ["البصرة", CENTER, "النجف", "4000"],
  ];
  const { fees } = await put("prices", rows);
  expect(fees[0]).toEqual({
    line: 4,
    place: "البصرة، مركز المحافظة، من النجف",
    ...{ before: 5000, after: 4000 },
  });
  expect(fees[1]).toMatchObject({ line: 2, before: 5000, after: 4500 });
  expect(fees[2]).toMatchObject({ line: 3, before: null, after: 500 });
});

test("إنهاء السعر ثم سعر أعلى منه رفعٌ يحتاج الإشعار", async () => {
  await put("areas", [["ميسان", "حي المعلمين", CENTER, "البصرة", ""]], "save=true");
  const price = (fee: string) => put("prices", [["ميسان", CENTER, "", fee]], "save=true");
  expect(await price("5000")).toMatchObject({ isSaved: true });
  expect(await price("ينتهي السعر")).toMatchObject({ isSaved: true });
  expect((await price("9000")).problems[0]?.problem).toMatch(/إشعار التجار/);
  expect(await price("4500")).toMatchObject({ isSaved: true, added: 1 });
});

test("الأجرة غير المفهومة تُرفض بالعربية", async () => {
  const { problems } = await put("prices", [
    ["ميسان", CENTER, "", ""],
    ["واسط", CENTER, "", "6000.5"],
  ]);
  expect(problems.map(({ problem }) => problem)).toEqual([
    "الأجرة (د.ع): فارغ",
    "الأجرة (د.ع): لم نفهم «6000.5»",
  ]);
});

test("الحالة الفارغة تُبقي المنطقة المتوقفة متوقفة", async () => {
  const stopped = ["النجف", "حي متوقف", CENTER, "النجف"];
  await put("areas", [[...stopped, ON]], "save=true");
  await put("areas", [[...stopped, "متوقفة"]], "save=true");
  expect(await put("areas", [[...stopped, ""]], "save=true")).toMatchObject({ same: 1 });
  expect((await areas()).find(({ name }) => name === "حي متوقف")?.isActive).toBe(false);
});

test("تغيير موقع منطقة لا يوقف شحنة تُسجل إليها، وملفان معاً يُحفظان", async () => {
  const [area] = await areas();
  await w.owner.query("begin");
  await w.owner.query("select id from areas where id = $1 for key share", [area?.id]);
  const moved = put("areas", [["البصرة", "العشار", "أطراف المحافظة", "البصرة", ""]]);
  const outcome = await Promise.race([
    moved,
    new Promise((done) => setTimeout(done, 5000, "waits")),
  ]);
  await w.owner.query("rollback");
  expect(outcome).not.toBe("waits");

  const names = Array.from({ length: 20 }, (_, i) => `حي معاً ${i}`);
  const rows = names.map((name) => ["النجف", name, CENTER, "النجف", ON]);
  const both = await Promise.all([
    put("areas", rows, "save=true"),
    put("areas", rows.toReversed(), "save=true"),
  ]);
  expect(both.map(({ added }) => added).toSorted()).toEqual([0, 20]);
});

test("سعر جديد، وسعر من فرع واحد، وسعر ينتهي", async () => {
  const rows = [
    ["النجف", CENTER, "", "4000"],
    ["نينوى", CENTER, "النجف", "4500"],
  ];
  expect(await put("prices", rows, "save=true")).toMatchObject({ added: 2, isSaved: true });
  expect((await prices()).find(({ originBranchId }) => originBranchId !== null)).toMatchObject({
    ...{ governorate: "nineveh", originBranchId: w.najaf.id, fee: 4500 },
  });
  const [ends] = await Promise.all([
    put("prices", [["كربلاء", CENTER, "", "ينتهي السعر"]], "save=true"),
  ]);
  expect(ends).toMatchObject({ same: 1, added: 0 });
});

test("ملف التنزيل يُرفع كما هو ولا يغيّر شيئاً", async () => {
  const exported = await w.app.inject({
    ...{ method: "GET", url: "/api/exports/areas?format=xlsx" },
    cookies: { dahab_session: w.cookies.admin },
  });
  const result = (await send("areas/file", exported.rawPayload)).json<SetupResult>();
  expect(result).toMatchObject({ added: 0, changed: 0, refused: 0 });
  expect(result.same).toBe((await areas()).length);
});

test("القالب يُفتح لمن يكتب الأسعار وحده، والملف الناقص يُرد", async () => {
  const get = (by: string) =>
    w.app.inject({ url: "/api/areas/template", cookies: { dahab_session: by } });
  expect((await get(w.cookies.admin)).statusCode).toBe(200);
  expect((await get(w.cookies.manager)).statusCode).toBe(403);
  const file = await fileOf("areas", []);
  expect((await send("areas/file?save=true", file, w.cookies.manager)).statusCode).toBe(403);
  expect((await send("areas/file", file)).json().fields.file).toMatch(/فارغ/);
  expect((await send("prices/file", file)).json().fields.file).toMatch(/من فرع/);
});
