/** قائمة الورق: كل شحنة مفتوحة في ورقة مكانها، ولا يظهر ما خرج من الفرع ولا ما لا يخصه */
import readXlsx from "read-excel-file/node";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createBranchWork } from "../../../test/branch-work.ts";

let b: Awaited<ReturnType<typeof createBranchWork>>;
beforeAll(async () => {
  b = await createBranchWork();
});
afterAll(() => b.close());

const listOf = async (cookie: string, branchId: number) => {
  const res = await b.call(
    cookie,
    "GET",
    `/api/exports/paper-list?format=xlsx&branchId=${branchId}`,
  );
  expect(res.statusCode, res.body).toBe(200);
  const sheets = await readXlsx(res.rawPayload);
  return Object.fromEntries(
    sheets.slice(0, -1).map(({ sheet, data }) => [
      sheet,
      data
        .slice(1)
        .map(([number]) => number)
        .filter(Boolean),
    ]),
  );
};

test("المخزن، ثم كل مندوب وحده، ثم ما في الطريق إلينا", async () => {
  const kept = await b.stored();
  const out = await b.stored();
  await b.goOut(b.people.courier, out);
  const [coming, gone] = [await b.create(), await b.stored()];
  const travel = (number: string, from: number, to: number) =>
    b.owner.query(
      `update shipments set status = 'in_transit', holder_type = 'courier',
         holder_user_id = $4, holder_name = 'سائق', current_branch_id = $2, next_branch_id = $3
       where number = $1`,
      [number, from, to, b.people.najafDriver.id],
    );
  await travel(coming, b.najaf.id, b.basra.id);
  await travel(gone, b.basra.id, b.mosul.id);
  const waiting = await b.create();

  const list = await listOf(b.cookies.manager, b.basra.id);
  expect(Object.keys(list)[0]).toBe("في المخزن");
  expect(list["في المخزن"]).toEqual([kept]);
  expect(list["في الطريق إلينا"]).toEqual([coming]);
  expect(Object.values(list).flat()).toContain(out);
  expect(Object.values(list).flat()).not.toContain(gone);

  const sender = await listOf(b.cookies.najafStore, b.najaf.id);
  expect(sender["عند التجار، لم تُستلم"]).toEqual([waiting]);
  // فرع غيره: لا شيء، ولو كتب رقمه
  expect(Object.values(await listOf(b.cookies.mosulManager, b.najaf.id)).flat()).toEqual([]);
});

test("مندوبان لهما الاسم نفسه: لكل منهما ورقته", async () => {
  const [one, other] = [await b.stored(), await b.stored()];
  for (const [number, person] of [
    [one, b.people.courier],
    [other, b.people.courier2],
  ] as const) {
    await b.owner.query(
      `update shipments set status = 'out_for_delivery', holder_type = 'courier',
         holder_user_id = $2, holder_name = 'علي حسن' where number = $1`,
      [number, person.id],
    );
  }
  const list = await listOf(b.cookies.manager, b.basra.id);
  expect([list["مع علي حسن"], list["مع علي حسن (2)"]].flat().toSorted()).toEqual(
    [one, other].toSorted(),
  );
});
