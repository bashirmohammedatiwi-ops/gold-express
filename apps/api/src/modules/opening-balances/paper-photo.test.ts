/** صورة الورقة التي وقّعها التاجر: لا توقيع بلا صورة، ومن يراها، ومتى تُمحى */
import type { OpeningStatementList } from "@dahab/shared";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createNight, LINE, type Night, SHOPS } from "../../../test/opening-night.ts";
import { newPhoto } from "../../../test/photo.ts";

let n: Night;
let first: number;
let second: number;
let openingId: number;

beforeAll(async () => {
  n = await createNight();
  // حسابات التجار تُفتح مرة، ثم تُرفع أسطرهم
  const draft = await n.start();
  await n.upload(draft, "merchants", SHOPS);
  await n.b.must(n.cookies.manager, "POST", `/api/openings/${draft}/merchants`);
  await n.startOver();
  openingId = await n.open({ dues: [LINE, { ...LINE, merchant: "102", oldNumber: "P-2" }] });
  first = await n.merchantAt("101");
  second = await n.merchantAt("102");
});
afterAll(() => n.b.close());

const statements = async () =>
  (
    await n.b.must<OpeningStatementList>(
      ...([n.cookies.manager, "GET", `/api/opening-statements?openingId=${openingId}`] as const),
    )
  ).items;
const opens = async (by: string, id: number) =>
  (await n.b.call(by, "GET", `/api/photos/${id}`)).statusCode;

test("بلا صورة، أو بملف ليس صورة: لا يُسجَّل شيء", async () => {
  for (const photo of [undefined, Buffer.from("%PDF-1.7 ليست صورة")]) {
    const res = await n.signPaper(n.cookies.manager, first, "331", photo);
    expect([res.statusCode, res.json().fields]).toEqual([422, { photo: expect.any(String) }]);
  }
  expect((await statements()).map(({ answer }) => answer)).toEqual([null, null]);
});

test("تبقى مع كشفه، ويراها من يعمل على النقل في فرعه والإدارة وحدهم", async () => {
  const photo = await newPhoto();
  const res = await n.signPaper(n.cookies.manager, first, "331", photo);
  expect(res.statusCode, res.body).toBe(200);
  const again = await n.signPaper(n.cookies.manager, second, "332", photo);
  expect([again.statusCode, again.json().fields.photo]).toEqual([
    422,
    expect.stringContaining("تاجر أ"),
  ]);
  const paperPhoto = (await statements()).find(
    ({ merchantId }) => merchantId === first,
  )?.paperPhoto;
  if (!paperPhoto) throw new Error("no photo on the statement");
  const { manager, accountant, office, courier } = n.cookies;
  for (const by of [manager, accountant, office]) expect(await opens(by, paperPhoto.id)).toBe(200);
  // مدير فرع آخر، ومندوب الفرع نفسه
  for (const by of [n.b.cookies.manager, courier]) {
    expect(await opens(by, paperPhoto.id)).toBeGreaterThanOrEqual(403);
  }

  // كل صورة قديمة بلا طلب تُمحى، وهذه دليل على رصيده
  await n.b.owner.query("update photos set created_at = created_at - interval '5 years'");
  await n.b.app.background.runNow("old_photos");
  expect(await opens(manager, paperPhoto.id)).toBe(200);
});

test("الصورة نفسها لتاجرين في لحظة واحدة: تُقبل لواحد", async () => {
  await n.startOver();
  openingId = await n.open({ dues: [LINE, { ...LINE, merchant: "102", oldNumber: "P-2" }] });
  const photo = await newPhoto();
  const both = await Promise.all(
    [first, second].map((id) => n.signPaper(n.cookies.manager, id, "340", photo)),
  );
  expect(both.map(({ statusCode }) => statusCode).sort()).toEqual([200, 422]);
  expect((await statements()).filter(({ answer }) => answer !== null)).toHaveLength(1);
});
