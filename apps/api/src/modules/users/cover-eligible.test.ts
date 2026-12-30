import { type Cover, isoDayOf, type UserList } from "@dahab/shared";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createWorld, type World } from "../../../test/world.ts";
import { PAGE } from "../../lib/page.ts";

let w: World;
let admin: string;
let manager: string;
let regional: string;
beforeAll(async () => {
  w = await createWorld();
  admin = await w.signIn(await w.addPerson("hq_admin", "company"));
  manager = await w.signIn(await w.addPerson("branch_manager", "branch", { branchId: w.basra.id }));
  regional = await w.signIn(
    await w.addPerson("region_manager", "region", { regionId: w.south.id }),
  );
});
afterAll(() => w.close());

const path = "/api/users?coverEligible=true";
const list = (cookie: string, extra = "") => w.must<UserList>(cookie, "GET", `${path}${extra}`);

test("مرشحو التغطية حسب نطاق المنفذ والأدوار التي يمنحها حتى لو تغير اسم دور المندوب", async () => {
  const branch = { branchId: w.basra.id };
  await w.owner.query(`insert into roles (key,label,hint,permissions,grants,requires_mfa)
    select 'custom_runner','مندوب مخصص',hint,permissions,grants,requires_mfa from roles where key='courier';
    insert into role_scopes(role,scope) values ('custom_runner','branch')`);
  const worker = await w.addPerson("operations", "branch", branch);
  const other = await w.addPerson("support", "branch", { branchId: w.najaf.id });
  const north = await w.addPerson("accountant", "branch", { branchId: w.mosul.id });
  const stopped = await w.addPerson("support", "branch", branch, { isActive: false });
  const carrier = await w.addPerson("custom_runner", "branch", branch);
  const driver = await w.addPerson("courier", "branch", branch);
  const peer = await w.addPerson("branch_manager", "branch", branch);
  const own = (await list(manager)).items;
  expect(own.map((u) => u.id)).toEqual([worker.id]);
  expect(own[0]?.manageable).toBe(true);
  const south = (await list(regional)).items.map((u) => u.id);
  expect(south).toEqual(expect.arrayContaining([worker.id, other.id, peer.id]));
  expect(south).not.toContain(north.id);
  const company = (await list(admin)).items;
  expect(company.every((u) => u.manageable && u.isActive)).toBe(true);
  const ids = company.map((u) => u.id);
  expect(ids).toContain(north.id);
  for (const person of [stopped, carrier, driver]) expect(ids).not.toContain(person.id);
  expect((await list(admin, `&id=${carrier.id}`)).items).toEqual([]);
  expect((await list(admin, "&status=inactive")).items).toEqual([]);
  expect(
    (await list(admin, `&q=${other.phone}&branchId=${w.najaf.id}`)).items.map((u) => u.id),
  ).toEqual([other.id]);
});

test("صلاحية القراءة أو العمل بتغطية لا تتيح طلب المرشحين", async () => {
  const reader = await w.signIn(
    await w.addPerson("supervisor", "branch", { branchId: w.basra.id }),
  );
  expect((await w.call(reader, "GET", "/api/users?coverEligible=false")).statusCode).toBe(200);
  expect((await w.call(reader, "GET", path)).statusCode).toBe(403);
  const person = await w.addPerson("support", "branch", { branchId: w.najaf.id });
  const cookie = await w.signIn(person);
  const today = isoDayOf(new Date());
  const [cover] = await w.must<Cover[]>(admin, "POST", "/api/covers", {
    userId: person.id,
    role: "branch_manager",
    branchIds: [w.basra.id],
    startsOn: today,
    endsOn: today,
    reason: "إجازة مدير الفرع",
  });
  expect(cover).toBeDefined();
  await w.must(cookie, "PUT", "/api/auth/work", { coverId: cover?.id });
  expect((await w.call(cookie, "GET", "/api/users")).statusCode).toBe(200);
  expect((await w.call(cookie, "GET", path)).statusCode).toBe(403);
});

test("تُستبعد الأسماء غير المؤهلة قبل عدّ الصفحة ولا يتكرر آخر مرشح", async () => {
  await w.owner.query(
    `insert into users(full_name,phone,role,scope,branch_id)
    select 'دفعة اختبار ' || n,'0789'||lpad(n::text,7,'0'),
      case when n%2=0 then 'support' else 'courier' end,'branch',$1
    from generate_series(1,$2::int) n`,
    [w.basra.id, 2 * (PAGE + 1)],
  );
  const filter = `&q=${encodeURIComponent("دفعة")}`;
  const first = await list(manager, filter);
  expect(first.items).toHaveLength(PAGE);
  expect(first.nextCursor).toBe(first.items.at(-1)?.id);
  const last = await list(manager, `${filter}&cursor=${first.nextCursor}`);
  expect(last.items).toHaveLength(1);
  expect(last.nextCursor).toBeNull();
  const all = [...first.items, ...last.items];
  expect(all.every((u) => u.role === "support")).toBe(true);
  expect(new Set(all.map((u) => u.id)).size).toBe(PAGE + 1);
});
