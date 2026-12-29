/** أرقام العمل: رقم واحد في كل مرة، ومن غيّره، والعودة إلى رقم الشركة */
import type { AuditList, WorkRulesView } from "@dahab/shared";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";

let w: BranchWork;
beforeAll(async () => {
  w = await createBranchWork();
});
beforeEach(() => w.owner.query("delete from work_rules"));
afterAll(() => w.close());

const COMPANY = null;
const patch = (over: object, cookie = w.cookies.admin) =>
  w.call(cookie, "PATCH", "/api/work-rules", {
    ...{ branchId: COMPANY, code: "payoutLimit", value: 1_500_000, was: null },
    ...over,
  });
const viewOf = (branchId: number | null, cookie = w.cookies.admin) =>
  w.must<WorkRulesView>(
    cookie,
    "GET",
    `/api/work-rules${branchId === null ? "" : `?branchId=${branchId}`}`,
  );

test("يتغير رقم واحد، وتبقى الأرقام الأخرى وعطلة الأسبوع كما هي", async () => {
  await w.must(w.cookies.admin, "PUT", "/api/work-rules", {
    ...{ branchId: COMPANY, rules: { keepDays: 4 }, daysOff: [5] },
  });
  expect((await patch({})).statusCode).toBe(200);
  const view = await viewOf(COMPANY);
  expect(view.own).toEqual({
    ...{ rules: { keepDays: 4, payoutLimit: 1_500_000 }, daysOff: [5], courierRates: [] },
  });
  expect(view.rules.payoutLimit).toBe(1_500_000);

  const entries = await w.must<AuditList>(
    w.cookies.admin,
    "GET",
    "/api/audit?action=work_rules.updated",
  );
  const [entry] = entries.items;
  expect(entry?.after).toEqual({ "دفعة تاجر تكفيها موافقة واحدة": 1_500_000 });
});

test("الفرع يعود إلى رقم الشركة، والشركة تعود إلى الرقم الأولي", async () => {
  await patch({ value: 1_500_000 });
  await patch({ branchId: w.basra.id, value: 500_000 });
  const own = await viewOf(w.basra.id);
  expect(own.rules.payoutLimit).toBe(500_000);
  expect(own.defaults.payoutLimit).toBe(1_500_000);

  await patch({ branchId: w.basra.id, value: null, was: 500_000 });
  expect((await viewOf(w.basra.id)).rules.payoutLimit).toBe(1_500_000);
  await patch({ value: null, was: 1_500_000 });
  const company = await viewOf(COMPANY);
  expect(company.own.rules).toEqual({});
  expect(company.rules.payoutLimit).toBe(company.defaults.payoutLimit);
});

test("آخر من غيّر الرقم الذي يسري هنا: الفرع إذا حدده لنفسه، وإلا فالشركة", async () => {
  await patch({ code: "keepDays", value: 5 });
  await patch({ code: "maxVisits", value: 4 });
  await patch({ branchId: w.basra.id, code: "keepDays", value: 2 });
  await patch({ code: "keepDays", value: 6, was: 5 });

  const { changes } = await viewOf(w.basra.id);
  expect(changes.keepDays).toMatchObject({ forCompany: false, before: null });
  expect(changes.maxVisits).toMatchObject({ forCompany: true });
  expect((await viewOf(COMPANY)).changes.keepDays).toMatchObject({ before: "5 أيام" });

  // بلا رقم خاص به يسري رقم الشركة، ثم يغيّرانه: يظهر الأخير منهما
  await patch({ branchId: w.basra.id, code: "keepDays", value: null, was: 2 });
  expect((await viewOf(w.basra.id)).changes.keepDays).toMatchObject({ forCompany: false });
  await patch({ code: "keepDays", value: 3, was: 6 });
  expect((await viewOf(w.basra.id)).changes.keepDays).toMatchObject({
    ...{ forCompany: true, before: "6 أيام" },
  });
});

test("مدير الفرع يرى من غيّر الرقم وإن لم يكن له سجل التغييرات", async () => {
  await patch({});
  expect((await w.call(w.cookies.store, "GET", "/api/audit")).statusCode).toBe(403);
  const { changes } = await viewOf(w.basra.id, w.cookies.manager);
  expect(changes.payoutLimit?.by).toBeTruthy();
});

test("لا يمحو أحد تغيير غيره وهو لا يدري، ولا يضيع رقم إذا غيّر اثنان معاً", async () => {
  await patch({ value: 1_500_000 });
  const late = await patch({ value: 900_000, was: null });
  expect(late.statusCode).toBe(409);
  expect(late.json().code).toBe("rule_changed");
  // تكرار الطلب نفسه ليس تعارضاً
  expect((await patch({ value: 1_500_000, was: null })).statusCode).toBe(200);

  const both = await Promise.all([
    patch({ branchId: w.mosul.id, code: "keepDays", value: 5 }),
    patch({ branchId: w.mosul.id, code: "maxVisits", value: 5 }),
  ]);
  expect(both.map(({ statusCode }) => statusCode)).toEqual([200, 200]);
  expect((await viewOf(w.mosul.id)).own.rules).toEqual({ keepDays: 5, maxVisits: 5 });

  const same = await Promise.all([
    patch({ branchId: w.najaf.id, code: "keepDays", value: 5 }),
    patch({ branchId: w.najaf.id, code: "keepDays", value: 7 }),
  ]);
  expect(same.map(({ statusCode }) => statusCode).sort()).toEqual([200, 409]);
});

test("الحدود تُقال بوحدتها، ولا يغيّر الأرقام إلا الإدارة", async () => {
  const low = await patch({ code: "maxVisits", value: 0 });
  expect(low.statusCode).toBe(422);
  expect(JSON.stringify(low.json())).toContain("أقل قيمة زيارة واحدة");
  expect((await patch({ code: "unknown" })).statusCode).toBe(422);
  expect((await patch({ branchId: 9999 })).statusCode).toBe(422);
  for (const cookie of [w.cookies.manager, w.cookies.store]) {
    expect((await patch({ branchId: w.basra.id }, cookie)).statusCode).toBe(403);
  }
});

test("عطلة الأسبوع وحدها، وتعود كما في الشركة", async () => {
  await patch({ branchId: w.basra.id, code: "keepDays", value: 5 });
  const put = (daysOff: number[] | null) =>
    w.must(w.cookies.admin, "PUT", "/api/work-rules/days-off", { branchId: w.basra.id, daysOff });
  await put([5, 6]);
  const view = await viewOf(w.basra.id);
  expect(view.own).toEqual({ rules: { keepDays: 5 }, daysOff: [5, 6], courierRates: [] });
  await put(null);
  expect((await viewOf(w.basra.id)).own.daysOff).toBeNull();
});

test("عمولات الأماكن وحدها، وما حُفظ معها يبقى", async () => {
  await patch({ code: "keepDays", value: 5 });
  const rates = [{ governorate: null, isCenter: false, fee: 3000 }];
  const put = (cookie: string, branchId: number | null, courierRates: object[]) =>
    w.call(cookie, "PUT", "/api/work-rules/courier-rates", { branchId, courierRates });
  expect((await put(w.cookies.admin, COMPANY, rates)).statusCode).toBe(200);
  expect((await viewOf(COMPANY)).own).toMatchObject({
    ...{ rules: { keepDays: 5 }, courierRates: rates },
  });
  // الفرع يرى ما يتبعه من الشركة، ولا يصير له
  expect(await viewOf(w.basra.id)).toMatchObject({
    ...{ own: { courierRates: [] }, companyRates: rates },
  });
  expect((await put(w.cookies.admin, COMPANY, [...rates, ...rates])).statusCode).toBe(422);
  expect((await put(w.cookies.manager, w.basra.id, [])).statusCode).toBe(403);
});
