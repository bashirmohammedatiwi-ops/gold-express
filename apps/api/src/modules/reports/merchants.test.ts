import {
  beforeSilenceList,
  type FilterValues,
  type MerchantsReport,
  type ShipmentTotals,
} from "@dahab/shared";
import { afterAll, beforeAll, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";

let w: BranchWork;
/** لا يرى الشحنات، ودوره يرى التجار */
let blind: string;

/** شحنات للتاجر، آخرها قبل هذا العدد من الأيام، ثم واحدة كل يوم قبلها */
async function sent(merchantId: number, daysAgo: number, count: number) {
  for (let n = 0; n < count; n += 1) {
    const number = await w.create({ merchantId });
    await w.owner.query(
      "update shipments set created_at = now() - make_interval(days => $2) where number = $1",
      [number, daysAgo + n],
    );
  }
}
const report = (cookie: string, query: Record<string, string> = {}) =>
  w.must<MerchantsReport>(cookie, "GET", `/api/reports/merchants?${new URLSearchParams(query)}`);
const listed = async (filters: FilterValues) =>
  (
    await w.must<ShipmentTotals>(
      w.cookies.admin,
      "GET",
      `/api/shipments/totals?${new URLSearchParams(filters as Record<string, string>)}`,
    )
  ).count;

beforeAll(async () => {
  w = await createBranchWork();
  blind = await w.signIn(await w.addPerson("accountant", "company"));
  await w.owner.query("update merchants set created_at = now() - interval '60 days'");
});
afterAll(() => w.close());

test("كل تاجر في حال واحدة حسب آخر شحنة له، والعدد قبلها عدد قائمته", async () => {
  await sent(w.shop, 8, 5);
  const { items, counts } = await report(w.cookies.admin);
  expect(counts).toEqual({ soon: 1, month: 0, quarter: 0, never: 1 });
  const [row] = items;
  if (!row) throw new Error("لا صف");
  expect(row).toMatchObject({ id: w.shop, days: 8, before: 5, silence: "soon" });
  expect(await listed(beforeSilenceList(row))).toBe(5);
  const never = await report(w.cookies.admin, { silence: "never" });
  expect(never.items).toMatchObject([{ id: w.shop2, lastDay: null, days: 60, before: 0 }]);
});

test("قليل الإرسال لا يُقال إنه يوشك أن يتوقف، ومن مضى عليه شهر متوقف", async () => {
  await sent(w.shop2, 10, 2);
  expect((await report(w.cookies.admin)).counts).toMatchObject({ soon: 1, never: 0 });
  await w.owner.query(
    "update shipments set created_at = created_at - interval '25 days' where merchant_id = $1",
    [w.shop2],
  );
  expect((await report(w.cookies.admin)).counts).toMatchObject({ soon: 1, month: 1 });
  await w.owner.query(
    "update shipments set created_at = created_at - interval '60 days' where merchant_id = $1",
    [w.shop2],
  );
  const { items, counts } = await report(w.cookies.admin, { silence: "quarter" });
  expect(counts).toEqual({ soon: 1, month: 0, quarter: 1, never: 0 });
  expect(items).toMatchObject([{ id: w.shop2, days: 95, before: 2 }]);
  // الموقوف من الإدارة ليس متوقفاً من نفسه
  await w.owner.query("update merchants set is_active = false where id = $1", [w.shop2]);
  expect((await report(w.cookies.admin)).counts.quarter).toBe(0);
});

test("المدير يرى تجار فرعه وحدهم، ومن لا يرى الشحنات يُرفض ولا يُقال له إنهم توقفوا", async () => {
  expect((await report(w.cookies.mosulManager)).counts.soon).toBe(0);
  await w.owner.query(
    "update roles set permissions = array_remove(permissions, 'shipments.read') where key = 'accountant'",
  );
  const refused = await w.call(blind, "GET", "/api/reports/merchants");
  expect(refused.statusCode).toBe(403);
  expect((await w.call(w.cookies.courier, "GET", "/api/reports/merchants")).statusCode).toBe(403);
});
