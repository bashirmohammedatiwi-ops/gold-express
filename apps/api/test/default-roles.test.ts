/** ما يفعله كل دور جاهز على الواجهة نفسها، ولا سيما ما لا يفعله */
import { DEFAULT_ROLES } from "@dahab/shared";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createWorld, type World } from "./world.ts";

let w: World;
beforeAll(async () => {
  w = await createWorld();
});
afterAll(() => w.close());

const TRACKING = "صفحة الزبون: يفتحها من معه الرابط، ولا جلسة فيها";
/** كتابة ليست بيد دوره: ما قبل الدخول، وحسابه هو، وصفحة الزبون. كل مسار آخر يُرفض */
const NOT_BY_ROLE: Record<string, string> = {
  "POST /api/auth/login": "الدخول نفسه",
  "POST /api/auth/logout": "يخرج من جلسته",
  "POST /api/auth/mfa": "رمز دخوله",
  "POST /api/auth/mfa/setup": "تحققه بخطوتين",
  "POST /api/auth/mfa/enable": "تحققه بخطوتين",
  "POST /api/auth/password": "كلمة سره",
  "DELETE /api/auth/sessions/{id}": "ينهي جهازاً لا يعرفه",
  "PUT /api/auth/work": "يبدّل إلى فرع يغطيه، وله فيه دور آخر",
  "PUT /api/track/{token}/place": TRACKING,
  "POST /api/track/{token}/messages": TRACKING,
  "POST /api/track/{token}/day": TRACKING,
  "POST /api/track/{token}/reports": TRACKING,
  "POST /api/track/{token}/reports/{key}/steps": TRACKING,
  "POST /api/track/{token}/receipt": TRACKING,
};

interface Operation {
  method: string;
  path: string;
}
async function writeRoutes(): Promise<Operation[]> {
  const { paths } = (await w.call(null, "GET", "/api/openapi.json")).json() as {
    paths: Record<string, Record<string, unknown>>;
  };
  return Object.entries(paths).flatMap(([path, methods]) =>
    Object.keys(methods)
      .filter((method) => method !== "get" && method !== "head")
      .map((method) => ({ method: method.toUpperCase(), path })),
  );
}

test("من دوره اطلاع فقط يُرفض من كل مسار يكتب، في الشركة وفي إقليم", async () => {
  const everywhere = await w.signIn(await w.addPerson("executive", "company"));
  const south = await w.signIn(await w.addPerson("executive", "region", { regionId: w.south.id }));
  const routes = await writeRoutes();
  expect(routes.length).toBeGreaterThan(300);
  const rows = async () =>
    (await w.owner.query("select count(*)::int as n from audit_log")).rows[0].n as number;
  const before = await rows();
  const opened: string[] = [];
  for (const { method, path } of routes) {
    const name = `${method} ${path}`;
    if (name in NOT_BY_ROLE) continue;
    const url = path.replaceAll(/\{[^}]+\}/g, "1");
    for (const cookie of [everywhere, south]) {
      const { statusCode } = await w.call(cookie, method, url, {});
      if (statusCode !== 403 && statusCode !== 401) opened.push(`${name}: ${statusCode}`);
    }
  }
  expect(opened).toEqual([]);
  expect(await rows()).toBe(before);
}, 120_000);

test("ما استُثني من المنع مسار موجود فعلاً", async () => {
  const names = new Set((await writeRoutes()).map(({ method, path }) => `${method} ${path}`));
  expect(Object.keys(NOT_BY_ROLE).filter((name) => !names.has(name))).toEqual([]);
});

const status = async (cookie: string, path: string) =>
  (await w.call(cookie, "GET", `/api/${path}`)).statusCode;

test("الإدارة العليا ترى التقارير والشحنات والتجار، ولا السجل", async () => {
  const cookie = await w.signIn(await w.addPerson("executive", "company"));
  for (const path of [
    "overview",
    "reports/map",
    "reports/profits",
    "reports/position",
    "reports/couriers",
    "shipments",
    "merchants",
    "exports/shipments?format=xlsx",
  ]) {
    expect([path, await status(cookie, path)]).toEqual([path, 200]);
  }
  expect(await status(cookie, "audit")).toBe(403);
});

test("كاتب الشحنات لا يفتح شاشة مال، ولا يرى نقد اليوم مجموعاً", async () => {
  const place = { branchId: w.najaf.id };
  const clerk = await w.signIn(await w.addPerson("data_entry", "branch", place));
  for (const path of [
    "cash-line",
    `cash-desk?branchId=${w.najaf.id}`,
    "cash-closings",
    "cash-transfers",
    "payouts",
    "payable-merchants",
    "expenses",
    "box-checks",
    "branch-days",
    "boxes",
    "reports/profits",
    "reports/settlements",
    "official-fees",
    "ledger-checks",
    "compensations",
    "users",
    "audit",
  ]) {
    expect([path, await status(clerk, path)]).toEqual([path, 403]);
  }
  expect((await w.must<{ flow: object }>(clerk, "GET", "/api/overview")).flow).toMatchObject({
    collected: null,
  });
  const { items } = await w.must<{ items: object[] }>(clerk, "GET", "/api/overview/branches");
  expect(items).toEqual([expect.objectContaining({ collected: null })]);
  expect(await status(clerk, "shipments/entries")).toBe(200);
  expect(await status(clerk, "shipment-uploads")).toBe(200);
});

test("المحاسب العام يقرأ مال الشركة ولا يدير موظفاً ولا دوراً، ولا يعدّ نقد مندوب", async () => {
  const general = await w.signIn(await w.addPerson("general_accountant", "company"));
  for (const path of [
    "reports/position",
    "reports/profits",
    "reports/settlements",
    "official-fees",
    "remit-branches",
    "cash-transfers",
    "cash-line",
    "ledger-checks",
  ]) {
    expect([path, await status(general, path)]).toEqual([path, 200]);
  }
  for (const path of ["users", "covers", "audit"]) {
    expect([path, await status(general, path)]).toEqual([path, 403]);
  }
  const courier = await w.addPerson("courier", "branch", { branchId: w.najaf.id });
  const role = DEFAULT_ROLES.find(({ key }) => key === "support");
  for (const [method, path, body] of [
    ["POST", "users", { fullName: "موظف", phone: "07811234567", role: "support" }],
    ["PUT", "roles/support", role],
    ["POST", `couriers/${courier.id}/cash-counts`, { notes: {}, oldSystem: null }],
  ] as const) {
    const res = await w.call(general, method, `/api/${path}`, body);
    expect([path, res.statusCode]).toEqual([path, 403]);
  }
});

test("مدير الفرع يعطي دور الكاتب، ولا يعطي المحاسب العام ولا الإدارة العليا", async () => {
  const manager = await w.signIn(
    await w.addPerson("branch_manager", "branch", { branchId: w.najaf.id }),
  );
  const give = async (role: string, scope: string, phone: string) => {
    const branchId = scope === "branch" ? w.najaf.id : null;
    const body = { fullName: "موظف جديد", phone, role, scope, regionId: null, branchId };
    return (await w.call(manager, "POST", "/api/users", body)).statusCode;
  };
  expect(await give("data_entry", "branch", "07811234501")).toBe(201);
  expect(await give("general_accountant", "company", "07811234502")).toBe(403);
  expect(await give("executive", "company", "07811234503")).toBe(403);
});
