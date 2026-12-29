import type { Cover, CoverList, Role, UserList } from "@dahab/shared";
import { afterAll, beforeAll, expect, test } from "vitest";
import { type BranchWork, createBranchWork, inDays } from "../../../test/branch-work.ts";

let w: BranchWork;
beforeAll(async () => {
  w = await createBranchWork();
});
afterAll(() => w.close());

test("رؤية التغطية لا تعني رؤية ملف الموظف أو يوم فرع التغطية أو حق إنهائها", async () => {
  const { admin, manager, mosulManager } = w.cookies;
  const person = await w.addPerson("support", "branch", { branchId: w.mosul.id });
  const [cover] = await w.must<Cover[]>(admin, "POST", "/api/covers", {
    userId: person.id,
    role: "accountant",
    branchIds: [w.basra.id],
    startsOn: inDays(0),
    endsOn: inDays(1),
    reason: "إجازة المحاسب",
  });
  if (!cover) throw new Error("لم تُنشأ التغطية");
  const seen = async (cookie: string) => {
    const list = await w.must<CoverList>(cookie, "GET", `/api/covers?userId=${person.id}`);
    const profile = await w.must<UserList>(cookie, "GET", `/api/users?id=${person.id}`);
    expect(list.items).toHaveLength(1);
    expect(list.items[0]?.canViewUser).toBe(profile.items.length === 1);
    return list.items[0];
  };
  expect(cover).toMatchObject({ canViewUser: true, branchInScope: true, canEnd: true });
  expect(await seen(manager)).toMatchObject({
    canViewUser: false,
    branchInScope: true,
    canEnd: true,
  });
  expect(await seen(mosulManager)).toMatchObject({
    canViewUser: true,
    branchInScope: false,
    canEnd: true,
  });
  const region = await w.signIn(
    await w.addPerson("region_manager", "region", { regionId: w.south.id }),
  );
  expect(await seen(region)).toMatchObject({ canViewUser: false, branchInScope: true });
  const role = await w.must<Role>(admin, "POST", "/api/roles", {
    label: "قارئ التغطيات",
    hint: "يتابع التغطيات دون تعديل",
    scopes: ["branch"],
    permissions: ["dashboard.use", "users.read"],
    grants: ["accountant"],
    requiresMfa: true,
  });
  const reader = await w.signIn(await w.addPerson(role.key, "branch", { branchId: w.basra.id }));
  expect(await seen(reader)).toMatchObject({
    canViewUser: false,
    branchInScope: true,
    canEnd: false,
  });
  const end = (cookie: string) =>
    w.call(cookie, "POST", `/api/covers/${cover.id}/end`, { reason: "عاد المحاسب" });
  expect((await end(reader)).statusCode).toBe(403);
  expect((await end(manager)).statusCode).toBe(200);
  expect(await seen(mosulManager)).toMatchObject({ state: "past", canEnd: false });
});
