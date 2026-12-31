/** تأخر الجواب فضغط مرة ثانية: شيء واحد في القاعدة، والجواب نفسه للاثنين. وما اختلف حقل فيه شيء آخر */
import { afterAll, beforeAll, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "./branch-work.ts";

let w: BranchWork;
beforeAll(async () => {
  w = await createBranchWork();
});
afterAll(() => w.close());

const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();

/** يضغطان معاً، ثم مرة بعدهما، ثم يغيّر شيئاً */
async function pressAgain(
  url: string,
  body: object,
  change: object,
  cookie = w.cookies.admin,
): Promise<number> {
  const send = (input: object) => w.must<{ id: number }>(cookie, "POST", url, input);
  const [first, again] = await Promise.all([send(body), send(body)]);
  expect(again.id).toBe(first.id);
  expect((await send(body)).id).toBe(first.id);
  expect((await send({ ...body, ...change })).id).not.toBe(first.id);
  return first.id;
}

test("إجازة المندوب", async () => {
  const day = (days: number) => inDays(days).slice(0, 10);
  await pressAgain(
    `/api/couriers/${w.people.courier.id}/leaves`,
    { from: day(3), to: day(4), note: null },
    { to: day(5) },
    w.cookies.supervisor,
  );
});

test("اتفاق السعر، وترتيب أسعاره لا يغيّره", async () => {
  const rate = { originBranchId: null, areaId: null, isCenter: null };
  const rates = [
    { ...rate, governorate: "basra", fee: 4000 },
    { ...rate, governorate: "najaf", fee: 3500 },
  ];
  const { rows: shops } = await w.owner.query(
    "select id from merchants where branch_id = $1 limit 1",
    [w.najaf.id],
  );
  const body = {
    ...{ merchantId: shops[0].id, storeId: null, returnFee: null, reason: "حجم كبير" },
    ...{ startsAt: inDays(1), endsAt: inDays(30), rates },
  };
  const url = "/api/agreements";
  const id = await pressAgain(url, body, { rates: [{ ...rates[0], fee: 4500 }, rates[1]] });
  const turned = { ...body, rates: rates.toReversed() };
  expect((await w.must<{ id: number }>(w.cookies.admin, "POST", url, turned)).id).toBe(id);
});

test("نصيب الفرع من الآن", async () => {
  const body = { branchId: w.basra.id, isCenter: true, effectiveFrom: null };
  const url = "/api/fee-shares";
  await pressAgain(url, { ...body, destinationShare: 2500 }, { destinationShare: 2600 });
  // رجع إلى الأول بعد أن غيّره: قرار ثالث، لا إعادة للأول
  const back = await w.must<{ id: number }>(w.cookies.admin, "POST", url, {
    ...body,
    destinationShare: 2500,
  });
  const { rows } = await w.owner.query(
    "select destination_share::int as share from fee_shares where branch_id = $1 order by id",
    [w.basra.id],
  );
  expect(rows.map(({ share }) => share)).toEqual([2500, 2600, 2500]);
  expect(back.id).toBeGreaterThan(0);
});

test("الرسم الرسمي لا يُحسب مرتين ولو كُتب بعد يوم", async () => {
  const body = { name: "رسم المنصة", kind: "per_shipment", value: 250, startsOn: "2026-01-01" };
  await pressAgain("/api/official-fees", body, { value: 300 });
});

test("أمر تمويل الفرع. وبعد دقيقة هو أمر ثانٍ", async () => {
  const body = { kind: "fund", branchId: w.basra.id, amount: 600_000 };
  const id = await pressAgain("/api/cash-transfers", body, { amount: 700_000 });
  await w.owner.query(
    "update cash_transfers set created_at = created_at - interval '2 minutes' where id = $1",
    [id],
  );
  const later = await w.must<{ id: number }>(w.cookies.admin, "POST", "/api/cash-transfers", body);
  expect(later.id).not.toBe(id);
});
