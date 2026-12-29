import { OWN_ORDER_SORTS, type OwnShipmentList } from "@dahab/shared";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import { createMerchantWork, type MerchantWork } from "../../../test/merchant-work.ts";
import { PAGE } from "../../lib/page.ts";

let b: BranchWork;
let m: MerchantWork;
const same: string[] = [];
let low: string;
let high: string;
const pending = "place=yours&mark=unprinted";
beforeAll(async () => {
  b = await createBranchWork();
  m = await createMerchantWork(b);
  high = await m.create({
    reference: "10",
    codAmount: 90_000,
    governorate: "nineveh",
    areaId: b.areas.mosul,
  });
  for (let i = 0; i < PAGE + 2; i++) same.push(await m.create());
  low = await m.create({ reference: "2", codAmount: 10_000 });
  const printed = await m.create({ reference: "1", codAmount: 5_000 });
  await m.owner.must("POST", "labels/printed", { numbers: [printed] });
  await b.owner.query(
    "update shipments set created_at = '2026-01-01 00:00:00.000001+00' where merchant_id = $1",
    [b.shop],
  );
  await m.put(high, "created_at = '2026-01-01 00:00:00.000002+00'");
  await m.put(low, "created_at = '2026-01-01 00:00:00.000000+00'");
});

afterAll(async () => {
  vi.restoreAllMocks();
  await b.close();
});

const list = (query: string, by = m.owner) => by.must<OwnShipmentList>("GET", `shipments?${query}`);

test("بلا فرز يبقى ترتيب المعرّفات من الأحدث ومؤشر الصفحات رقماً", async () => {
  const first = await list(pending);
  expect(first.items.map((s) => s.number)).toEqual([low, ...same.toReversed()].slice(0, PAGE));
  expect(typeof first.nextCursor).toBe("number");
  expect(await m.numbers(`${pending}&cursor=${first.nextCursor}`)).toEqual(
    [...same.toReversed(), high].slice(PAGE - 1),
  );
});

for (const sort of OWN_ORDER_SORTS) {
  for (const order of ["asc", "desc"]) {
    test(`الفرز ${sort} ${order} يشمل كامل الطابور حتى مع تساوي القيم`, async () => {
      const query = `${pending}&sort=${sort}&order=${order}`;
      const first = await list(query);
      expect(first.items).toHaveLength(PAGE);
      expect(first.nextCursor).not.toBeNull();
      const second = await list(`${query}&cursor=${first.nextCursor}`);
      expect(second.nextCursor).toBeNull();
      const numbers = [...first.items, ...second.items].map((s) => s.number);
      const ascending = order === "asc";
      const forward =
        sort === "area"
          ? [high, ...same, low]
          : sort === "governorate"
            ? [...same, low, high]
            : [low, ...same, high];
      const expected =
        sort === "reference"
          ? ascending
            ? [low, high, ...same]
            : [high, low, ...same.toReversed()]
          : ascending
            ? forward
            : forward.toReversed();
      expect(numbers).toEqual(expected);
    });
  }
}

test("البحث والمحافظة المسموح بها يضيّقان الفرز ولا يفتح مؤشر تاجر آخر شحناته", async () => {
  const query = "sort=codAmount&order=desc";
  expect(await m.numbers(`${query}&channel=none&governorate=nineveh`)).toEqual([high]);
  expect(await m.numbers(`${query}&channel=9999999`)).toEqual([]);
  expect(await m.numbers(`${query}&q=07705550121&governorate=nineveh`)).toEqual([high]);
  const { device } = await m.hire("viewer", [], { governorates: ["nineveh"] });
  expect(await m.numbers(`${pending}&${query}`, device)).toEqual([high]);
  const { nextCursor } = await list(query);
  // يمر المبلغ الأصغر بعد نقطة الفصل لو لم يُشترط نطاق العضو في قراءة المؤشر.
  const other = await m.create({ codAmount: 20_000 }, m.stranger);
  expect(await m.numbers(query, m.stranger)).toEqual([other]);
  expect(await m.numbers(`${query}&cursor=${nextCursor}`, m.stranger)).toEqual([]);
  expect((await m.owner.call("GET", "shipments?sort=unknown")).statusCode).toBe(422);
});
