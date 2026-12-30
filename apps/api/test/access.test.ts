import type { AuditEntry, Branch, Overview, Region, User } from "@dahab/shared";
import { gt, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { Db } from "../src/db/client.ts";
import { branches, users } from "../src/db/schema/index.ts";
import type { Actor } from "../src/lib/actor.ts";
import { APP_URL } from "./env.ts";
import { actorOf, createWorld, type Person, type World } from "./world.ts";

let w: World;
let admin: string;
let south: string;
let najaf: string;
let najafManager: Person;
let najafCourier: Person;
let mosulCourier: Person;

beforeAll(async () => {
  w = await createWorld();
  najafManager = await w.addPerson("branch_manager", "branch", { branchId: w.najaf.id });
  najafCourier = await w.addPerson("courier", "branch", { branchId: w.najaf.id });
  mosulCourier = await w.addPerson("courier", "branch", { branchId: w.mosul.id });
  await w.addPerson("courier", "branch", { branchId: w.basra.id });
  admin = await w.signIn(await w.addPerson("hq_admin", "company"));
  south = await w.signIn(await w.addPerson("region_manager", "region", { regionId: w.south.id }));
  najaf = await w.signIn(najafManager);
});
afterAll(() => w.close());

const names = async (cookie: string) =>
  ((await w.call(cookie, "GET", "/api/branches")).json() as Branch[]).map((b) => b.code).sort();
const listUsers = async (cookie: string, query = "") =>
  (await w.call(cookie, "GET", `/api/users${query}`)).json().items as User[];

let phone = 0;
const newUser = (over: object = {}) => ({
  fullName: "موظف جديد",
  phone: `0781${String(1_000_000 + phone++)}`,
  role: "courier",
  scope: "branch",
  regionId: null,
  branchId: w.najaf.id,
  ...over,
});

describe("كل مستوى يرى نطاقه فقط", () => {
  test("الفروع", async () => {
    expect(await names(admin)).toEqual(["BSR", "MSL", "NJF"]);
    expect(await names(south)).toEqual(["BSR", "NJF"]);
    expect(await names(najaf)).toEqual(["NJF"]);
  });

  test("الأقاليم وعدد فروعها", async () => {
    const regions = (await w.call(admin, "GET", "/api/regions")).json() as Region[];
    expect(regions.map((r) => r.branchCount).sort()).toEqual([1, 2]);
    expect((await w.call(south, "GET", "/api/regions")).json()).toHaveLength(1);
  });

  test("المستخدمون، حتى مع فلتر على فرع آخر", async () => {
    expect((await listUsers(najaf)).every((u) => u.branchId === w.najaf.id)).toBe(true);
    expect(await listUsers(najaf, `?branchId=${w.mosul.id}`)).toEqual([]);
    expect(await listUsers(najaf, `?q=${mosulCourier.phone}`)).toEqual([]);
    expect(await listUsers(najaf, `?id=${mosulCourier.id}`)).toEqual([]);
    expect(await listUsers(admin, `?id=${mosulCourier.id}`)).toHaveLength(1);
    expect(await listUsers(south, `?branchId=${w.mosul.id}`)).toEqual([]);
    expect(await listUsers(south, `?branchId=${w.basra.id}`)).toHaveLength(1);
    expect(await listUsers(admin, `?branchId=${w.mosul.id}`)).toHaveLength(1);
  });

  test("أرقام الرئيسية", async () => {
    const mine = (await w.call(najaf, "GET", "/api/overview")).json();
    expect(mine.team.couriers).toBe(1);
    expect(mine.week).toHaveLength(7);
    const all = (await w.call(admin, "GET", "/api/overview")).json() as Overview;
    expect(all.team?.couriers).toBe(3);
    expect(all.withoutManager.count).toBe(2);
    expect(all.regions.map((r) => r.branchCount).sort()).toEqual([1, 2]);
    const region = (await w.call(admin, "GET", `/api/overview?regionId=${w.south.id}`)).json();
    expect(region.team.couriers).toBe(2);
    const board = (await w.call(admin, "GET", "/api/overview/branches?show=headless")).json();
    expect(board).toMatchObject({ total: 2, counts: { all: 3, headless: 2, stopped: 0 } });
    expect((await w.call(najaf, "GET", "/api/overview/branches")).json().total).toBe(1);
    const second = await w.call(admin, "GET", "/api/overview/branches?size=2&page=2");
    expect(second.json().items).toHaveLength(1);
    const down = (await w.call(admin, "GET", `/api/overview?branchId=${w.mosul.id}`)).json();
    expect(down.team.couriers).toBe(1);
    expect((await w.call(najaf, "GET", `/api/overview?branchId=${w.mosul.id}`)).statusCode).toBe(
      404,
    );
  });

  test("سجل التغييرات", async () => {
    await w.call(admin, "PATCH", `/api/branches/${w.mosul.id}`, { address: "شارع المجموعة" });
    const read = async (cookie: string) =>
      (await w.call(cookie, "GET", "/api/audit")).json().items as AuditEntry[];
    expect((await read(admin))[0]).toMatchObject({
      action: "branch.updated",
      before: { address: null },
      after: { address: "شارع المجموعة" },
    });
    for (const cookie of [najaf, south]) {
      expect((await read(cookie)).some((e) => e.branchName === "الموصل")).toBe(false);
    }
    expect((await read(najaf)).length).toBeGreaterThan(0);
  });
});

describe("القاعدة تعزل وحدها، حتى لو نسي الكود الشرط", () => {
  const actor = (over: Partial<Actor>): Actor =>
    actorOf("branch_manager", najafManager.id, {
      branchId: w.najaf.id,
      branchRegionId: w.south.id,
      ...over,
    });

  test("استعلام بلا أي شرط", async () => {
    const rows = await w.db.asActor(actor({}), (tx) => tx.select().from(users));
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((u) => u.branchId === w.najaf.id)).toBe(true);
    const region = actor({ scope: "region", regionId: w.south.id, branchId: null });
    const seen = await w.db.asActor(region, (tx) => tx.select().from(branches));
    expect(seen.map((b) => b.code).sort()).toEqual(["BSR", "NJF"]);
  });

  test("تعديل شامل لا يخرج من الفرع، ولا يمكن نقل موظف إلى فرع آخر", async () => {
    const touched = await w.db.asActor(actor({}), (tx) =>
      tx.update(users).set({ updatedAt: new Date() }).returning({ branchId: users.branchId }),
    );
    expect(touched.every((u) => u.branchId === w.najaf.id)).toBe(true);
    await expect(
      w.db.asActor(actor({}), (tx) => tx.update(users).set({ branchId: w.mosul.id })),
    ).rejects.toThrow();
  });

  test("اتصال واحد يخدم فرعين بالتتابع، ولا يبقى فيه شيء من الأول", async () => {
    // هكذا يعمل PgBouncer: الاتصال نفسه ينتقل بين الطلبات بعد كل معاملة
    const single = new Db(APP_URL, 1);
    const branchesSeen = (over: Partial<Actor>) =>
      single.asActor(actor(over), async (tx) =>
        (await tx.select().from(branches)).map((branch) => branch.code),
      );
    expect(await branchesSeen({})).toEqual(["NJF"]);
    expect(await branchesSeen({ branchId: w.mosul.id, branchRegionId: w.north.id })).toEqual([
      "MSL",
    ]);
    await expect(
      single.asActor(actor({}), () => Promise.reject(new Error("failed"))),
    ).rejects.toThrow("failed");
    expect(await branchesSeen({ branchId: w.basra.id })).toEqual(["BSR"]);
    await single.close();
  });

  test("خطة محفوظة لاستعلام تكرر لا تحمل نطاق من سأله قبلها", async () => {
    const single = new Db(APP_URL, 1);
    const seenBy = (branchId: number) =>
      single.asActor(actor({ branchId }), (tx) =>
        tx.select({ id: branches.id }).from(branches).where(gt(branches.id, 0)),
      );
    for (let turn = 0; turn < 40; turn++) {
      for (const { id } of [w.najaf, w.mosul]) expect(await seenBy(id)).toEqual([{ id }]);
    }
    const { rows } = await single.asSystem((tx) =>
      tx.execute(
        sql`select 1 from pg_prepared_statements where statement like '%from "branches"%'`,
      ),
    );
    expect(rows).not.toHaveLength(0);
    await single.close();
  });

  test("اتصال بلا نطاق لا يرى شيئاً", async () => {
    const { Client } = await import("pg");
    const raw = new Client({ connectionString: APP_URL });
    await raw.connect();
    for (const table of ["users", "branches", "regions", "sessions", "audit_log"]) {
      expect((await raw.query(`select * from ${table}`)).rowCount).toBe(0);
    }
    await expect(raw.query("delete from users")).rejects.toThrow(/permission denied/);
    await expect(raw.query("update audit_log set action = 'x'")).rejects.toThrow(
      /permission denied/,
    );
    await raw.end();
    await expect(w.owner.query("delete from audit_log")).rejects.toThrow(/append-only/);
  });
});

describe("إدارة المستخدمين", () => {
  test("منح محفوظة بلا إدارة الموظفين لا تتيح التعديل أو اختيار الدور للمنح", async () => {
    const created = await w.call(admin, "POST", "/api/roles", {
      label: "قراءة فريق الفرع",
      hint: "مشاهدة الموظفين دون تعديلهم",
      scopes: ["branch"],
      permissions: ["dashboard.use", "users.read"],
      grants: ["courier"],
      requiresMfa: true,
    });
    expect(created.statusCode).toBe(201);
    const reader = await w.signIn(
      await w.addPerson(created.json().key, "branch", { branchId: w.najaf.id }),
    );
    const [courier] = await listUsers(reader, `?id=${najafCourier.id}`);
    expect(courier).toMatchObject({ id: najafCourier.id, manageable: false });
    const roles = (await w.call(reader, "GET", "/api/roles")).json();
    expect(roles).toContainEqual(expect.objectContaining({ key: "courier", grantable: false }));
    expect(
      (await w.call(reader, "PATCH", `/api/users/${najafCourier.id}`, { fullName: "اسم تجريبي" }))
        .statusCode,
    ).toBe(403);
  });
  test("مدير الفرع يضيف موظفاً لفرعه، والموظف يدخل بالكلمة المؤقتة", async () => {
    const res = await w.call(najaf, "POST", "/api/users", newUser({ role: "operations" }));
    expect(res.statusCode).toBe(201);
    const { user, temporaryPassword } = res.json();
    expect(user.manageable).toBe(true);
    const cookie = await w.passwordOnly(user.phone, temporaryPassword);
    expect((await w.call(cookie, "GET", "/api/auth/me")).json().stage).toBe("change_password");
    const { rows } = await w.owner.query("select * from audit_log where entity_id = $1", [user.id]);
    expect(JSON.stringify(rows)).not.toContain(temporaryPassword);
  });

  test("لا أحد يمنح أعلى من دوره أو أوسع من نطاقه", async () => {
    const attempts: [string, object][] = [
      [najaf, newUser({ role: "branch_manager" })],
      [najaf, newUser({ role: "hq_admin", scope: "company", branchId: null })],
      [najaf, newUser({ role: "accountant", scope: "company", branchId: null })],
      [najaf, newUser({ branchId: w.mosul.id })],
      [
        south,
        newUser({ role: "region_manager", scope: "region", branchId: null, regionId: w.south.id }),
      ],
      [south, newUser({ role: "branch_manager", branchId: w.mosul.id })],
      [south, newUser({ role: "auditor", scope: "region", branchId: null, regionId: w.south.id })],
    ];
    for (const [cookie, body] of attempts) {
      expect((await w.call(cookie, "POST", "/api/users", body)).statusCode).toBeGreaterThanOrEqual(
        403,
      );
    }
    const mixed = newUser({ role: "hq_admin", scope: "branch" });
    expect((await w.call(admin, "POST", "/api/users", mixed)).statusCode).toBe(422);
  });

  test("لا يعدل نفسه ولا مديره ولا موظف فرع آخر", async () => {
    const promote = {
      placement: { role: "courier", scope: "branch", regionId: null, branchId: w.najaf.id },
    };
    const patch = async (cookie: string, id: string) =>
      (await w.call(cookie, "PATCH", `/api/users/${id}`, promote)).statusCode;
    expect(await patch(najaf, najafManager.id)).toBe(403);
    expect(await patch(najaf, mosulCourier.id)).toBe(404);
    const peer = await w.addPerson("branch_manager", "branch", { branchId: w.najaf.id });
    expect(await patch(najaf, peer.id)).toBe(403);
    for (const action of ["reset-password", "reset-mfa"]) {
      const res = await w.call(najaf, "POST", `/api/users/${peer.id}/${action}`);
      expect(res.statusCode).toBe(403);
    }
  });

  test("لا يرفع موظفاً يديره إلى دور لا يملك منحه", async () => {
    const placement = {
      role: "branch_manager",
      scope: "branch",
      regionId: null,
      branchId: w.najaf.id,
    };
    const res = await w.call(najaf, "PATCH", `/api/users/${najafCourier.id}`, { placement });
    expect(res.statusCode).toBe(403);
  });

  test("الأدوار التنفيذية والمدقق لا يديرون المستخدمين", async () => {
    const ops = await w.signIn(await w.addPerson("operations", "branch", { branchId: w.najaf.id }));
    expect((await w.call(ops, "GET", "/api/users")).statusCode).toBe(403);
    expect((await w.call(ops, "GET", "/api/audit")).statusCode).toBe(403);
    const auditor = await w.signIn(await w.addPerson("auditor", "company"));
    expect((await w.call(auditor, "GET", "/api/users")).statusCode).toBe(200);
    expect((await w.call(auditor, "POST", "/api/users", newUser())).statusCode).toBe(403);
    expect(
      (await w.call(auditor, "PATCH", `/api/branches/${w.najaf.id}`, { name: "تجربة" })).statusCode,
    ).toBe(403);
    const courier = await w.signIn(najafCourier);
    expect((await w.call(courier, "GET", "/api/overview")).statusCode).toBe(403);
  });

  test("إيقاف الحساب يخرجه فوراً ويمنع دخوله", async () => {
    const p = await w.addPerson("operations", "branch", { branchId: w.najaf.id });
    const cookie = await w.signIn(p);
    expect(
      (await w.call(najaf, "PATCH", `/api/users/${p.id}`, { isActive: false })).statusCode,
    ).toBe(200);
    expect((await w.call(cookie, "GET", "/api/auth/me")).statusCode).toBe(401);
    await expect(w.passwordOnly(p.phone)).rejects.toThrow(/متوقف/);
  });

  test("نقل موظف: الفرع القديم لا يراه، ويعرف أنه انتقل", async () => {
    const p = await w.addPerson("operations", "branch", { branchId: w.najaf.id });
    const placement = { role: "operations", scope: "branch", regionId: null, branchId: w.mosul.id };
    const res = await w.call(admin, "PATCH", `/api/users/${p.id}`, { placement });
    expect(res.json().branchName).toBe("الموصل");
    expect(await listUsers(najaf, `?q=${p.phone}`)).toEqual([]);
    const log = (await w.call(najaf, "GET", `/api/audit?userId=${p.id}`)).json().items;
    expect(log.map((e: AuditEntry) => e.action)).toEqual(["user.moved_out"]);
  });

  test("إعادة ضبط التحقق بخطوتين تطلب إعداده من جديد", async () => {
    const p = await w.addPerson("accountant", "branch", { branchId: w.najaf.id });
    const reset = await w.call(admin, "POST", `/api/users/${p.id}/reset-mfa`);
    expect(reset.statusCode).toBe(200);
    const cookie = await w.passwordOnly(p.phone);
    expect((await w.call(cookie, "GET", "/api/auth/me")).json().stage).toBe("setup_mfa");
  });

  test("رقم مكرر يظهر على حقل الهاتف", async () => {
    const res = await w.call(admin, "POST", "/api/users", newUser({ phone: najafCourier.phone }));
    expect(res.statusCode).toBe(409);
    expect(res.json().fields.phone).toBeTruthy();
  });

  test("القائمة على دفعات بلا تكرار أو نقص", async () => {
    for (let i = 0; i < 55; i++) await w.addPerson("courier", "branch", { branchId: w.basra.id });
    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const query: string = `?branchId=${w.basra.id}${cursor ? `&cursor=${cursor}` : ""}`;
      const page = (await w.call(admin, "GET", `/api/users${query}`)).json();
      seen.push(...page.items.map((u: User) => u.id));
      cursor = page.nextCursor;
    } while (cursor);
    expect(seen).toHaveLength(56);
    expect(new Set(seen).size).toBe(56);
  });
});

describe("الفروع", () => {
  const branch = {
    code: "krb",
    name: "كربلاء",
    governorate: "karbala",
    phone: "",
    address: "",
    stage: "working",
  };

  test("الإدارة العامة وحدها تفتح فرعاً", async () => {
    for (const cookie of [south, najaf]) {
      const res = await w.call(cookie, "POST", "/api/branches", { ...branch, regionId: null });
      expect(res.statusCode).toBe(403);
    }
    const body = { ...branch, regionId: w.south.id };
    expect((await w.call(admin, "POST", "/api/branches", body)).statusCode).toBe(201);
    expect(await names(south)).toContain("KRB");
    const again = await w.call(admin, "POST", "/api/branches", body);
    expect(again.statusCode).toBe(409);
  });

  test("إيقاف الفرع يوقف دخول موظفيه حتى يعود", async () => {
    const p = await w.addPerson("operations", "branch", { branchId: w.mosul.id });
    const cookie = await w.signIn(p);
    const set = (isActive: boolean) =>
      w.call(admin, "PATCH", `/api/branches/${w.mosul.id}`, { isActive, closeReason: "ترميم" });
    await set(false);
    expect((await w.call(cookie, "GET", "/api/auth/me")).statusCode).toBe(401);
    await expect(w.passwordOnly(p.phone)).rejects.toThrow(/فرعك مغلق/);
    await set(true);
    await w.passwordOnly(p.phone);
  });
});
