/** كل اختبار هنا يمثل هجوماً أو خطأ وجدته مراجعة الأمان، حتى لا يرجع */
import { canGrantRole, DEFAULT_ROLES } from "@dahab/shared";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { buildApp } from "../src/app.ts";
import { auditLog, userSecrets, users } from "../src/db/schema/index.ts";
import type { Actor } from "../src/lib/actor.ts";
import { totpCode, totpStep } from "../src/lib/crypto.ts";
import { OWNER_URL } from "./env.ts";
import {
  actorOf,
  CARRIERS_ORIGIN,
  COURIER_ORIGIN,
  createWorld,
  MERCHANT_ORIGIN,
  ORIGIN,
  PASSWORD,
  type Person,
  PORTAL_ORIGIN,
  type World,
} from "./world.ts";

let w: World;
let admin: Person;
let adminCookie: string;
let manager: Person;
let managerCookie: string;
let courier: Person;

beforeAll(async () => {
  w = await createWorld();
  admin = await w.addPerson("hq_admin", "company");
  adminCookie = await w.signIn(admin);
  manager = await w.addPerson("branch_manager", "branch", { branchId: w.najaf.id });
  managerCookie = await w.signIn(manager);
  courier = await w.addPerson("courier", "branch", { branchId: w.najaf.id });
});
beforeEach(async () => {
  await w.owner.query("delete from login_throttle");
});
afterAll(() => w.close());

const accountant = () => w.addPerson("accountant", "branch", { branchId: w.najaf.id });
const status = async (cookie: string, method: string, url: string, body?: object) =>
  (await w.call(cookie, method, url, body)).statusCode;
const actions = async (entityId: string) =>
  (
    await w.owner.query("select action from audit_log where entity_id = $1 order by id", [entityId])
  ).rows.map((r) => r.action as string);

const login = (
  phone: string,
  password: string,
  { ip = "10.0.0.1", forwarded, device }: { ip?: string; forwarded?: string; device?: string } = {},
) =>
  w.app.inject({
    method: "POST",
    url: "/api/auth/login",
    remoteAddress: ip,
    headers: { origin: ORIGIN, ...(forwarded ? { "x-forwarded-for": forwarded } : {}) },
    ...(device ? { cookies: { dahab_device: device } } : {}),
    payload: { phone, password },
  });

describe("تخمين كلمة السر", () => {
  test("تزوير X-Forwarded-For لا يغير العنوان المسجل ولا يتجاوز الحد", async () => {
    const p = await accountant();
    for (let i = 0; i < 5; i++) await login(p.phone, "wrong", { forwarded: `1.2.3.${i}` });
    expect((await login(p.phone, "wrong", { forwarded: "1.2.3.99" })).statusCode).toBe(429);
    const { rows } = await w.owner.query("select distinct ip from audit_log where entity_id = $1", [
      p.id,
    ]);
    expect(rows).toEqual([{ ip: "10.0.0.1" }]);
  });

  test("من يخمّن من عنوانه لا يقفل الحساب على صاحبه", async () => {
    const p = await accountant();
    for (let i = 0; i < 8; i++) await login(p.phone, "wrong", { ip: "10.6.6.6" });
    expect((await login(p.phone, PASSWORD, { ip: "10.6.6.6" })).statusCode).toBe(429);
    expect((await login(p.phone, PASSWORD, { ip: "10.0.0.2" })).statusCode).toBe(200);
  });

  test("من عناوين كثيرة يُبطَّأ، وجهاز صاحب الحساب يبقى يعمل", async () => {
    const p = await accountant();
    const first = await login(p.phone, PASSWORD);
    const cookie = first.cookies.find((c) => c.name === "dahab_session")?.value ?? "";
    const verified = await w.call(cookie, "POST", "/api/auth/mfa", {
      code: totpCode(p.secret, totpStep()),
    });
    const device = verified.cookies.find((c) => c.name === "dahab_device");
    expect(device).toMatchObject({ httpOnly: true, sameSite: "Strict" });

    await w.owner.query("update login_throttle set failures = 40 where key = $1", [
      `login:${p.phone}`,
    ]);
    const stranger = await login(p.phone, PASSWORD, { ip: "10.7.7.7" });
    expect(stranger.json().code).toBe("slow_down");
    expect((await login(p.phone, PASSWORD, { device: device?.value ?? "" })).statusCode).toBe(200);
    // المحاولة المرفوضة لا تمدد الانتظار، فبعد دقيقة تُقبل محاولة
    await w.owner.query("update login_throttle set last_at = now() - interval '61 seconds'");
    expect((await login(p.phone, PASSWORD, { ip: "10.7.7.7" })).statusCode).toBe(200);
  });

  test("جهاز موظف لا ينفع مع حساب غيره", async () => {
    const [a, b] = [await accountant(), await accountant()];
    const cookie = await w.passwordOnly(a.phone);
    const verified = await w.call(cookie, "POST", "/api/auth/mfa", {
      code: totpCode(a.secret, totpStep()),
    });
    const device = verified.cookies.find((c) => c.name === "dahab_device")?.value ?? "";
    for (let i = 0; i < 5; i++) await login(b.phone, "wrong", { device });
    expect((await login(b.phone, PASSWORD, { device })).statusCode).toBe(429);
    expect((await login(b.phone, PASSWORD, { ip: "10.0.0.3" })).statusCode).toBe(200);
  });
});

describe("محاولات على أمان الحساب", () => {
  test("رمز خاطئ وكلمة حالية خاطئة يُسجلان ويراهما صاحب الحساب", async () => {
    const p = await accountant();
    const half = await w.passwordOnly(p.phone);
    await w.call(half, "POST", "/api/auth/mfa", { code: "AAAAAAAAAA" });
    const cookie = await w.signIn(p);
    await w.call(cookie, "POST", "/api/auth/password", {
      currentPassword: "wrong",
      newPassword: "another-password",
    });
    const events = (await w.call(cookie, "GET", "/api/auth/security")).json();
    expect(events.map((e: { action: string }) => e.action)).toEqual([
      "auth.password_failed",
      "auth.mfa_failed",
    ]);
  });

  test("جلسة مفتوحة لا تربط هاتفاً جديداً بلا كلمة السر", async () => {
    const p = await w.addPerson(
      "operations",
      "branch",
      { branchId: w.najaf.id },
      { mfaEnabledAt: null },
    );
    const cookie = await w.passwordOnly(p.phone);
    expect(await status(cookie, "POST", "/api/auth/mfa/setup", {})).toBe(422);
    expect(await status(cookie, "POST", "/api/auth/mfa/setup", { password: PASSWORD })).toBe(200);
  });
});

describe("إعادة ضبط حساب مالي أو إداري", () => {
  test("مدير الفرع لا يلغي خطوتي محاسبه، ويلغيها لموظف عادي", async () => {
    const p = await accountant();
    expect(await status(managerCookie, "POST", `/api/users/${p.id}/reset-mfa`)).toBe(403);
    expect(await status(managerCookie, "POST", `/api/users/${courier.id}/reset-mfa`)).toBe(200);
  });

  test("لا ينفذ شخص واحد الإجراءين، بأي ترتيب", async () => {
    for (const [first, second] of [
      ["reset-password", "reset-mfa"],
      ["reset-mfa", "reset-password"],
    ]) {
      const p = await accountant();
      expect(await status(adminCookie, "POST", `/api/users/${p.id}/${first}`)).toBe(200);
      const res = await w.call(adminCookie, "POST", `/api/users/${p.id}/${second}`);
      expect(res.json().code).toBe("second_person");
    }
    // المدير يصدر الكلمة والإدارة تلغي الخطوتين: شخصان
    const p = await accountant();
    expect(await status(managerCookie, "POST", `/api/users/${p.id}/reset-password`)).toBe(200);
    expect(await status(adminCookie, "POST", `/api/users/${p.id}/reset-mfa`)).toBe(200);
    const board = (await w.call(adminCookie, "GET", "/api/overview")).json();
    expect(board.team.mfaResets).toBeGreaterThanOrEqual(3);
  });

  test("تغيير الدور ليس طريقاً إلى حساب المحاسب", async () => {
    const at = { scope: "branch", regionId: null, branchId: w.najaf.id, stationId: null };
    const setRole = async (cookie: string, person: Person, role: string) =>
      w.call(cookie, "PATCH", `/api/users/${person.id}`, { placement: { ...at, role } });

    const p = await accountant();
    expect((await setRole(managerCookie, p, "courier")).statusCode).toBe(403);

    // المدير العام ينزله، ثم يصدر كلمته ويغيّرها بنفسه: لا يعيده محاسباً، ويعيده غيره
    expect((await setRole(adminCookie, p, "courier")).statusCode).toBe(200);
    const reset = await w.call(adminCookie, "POST", `/api/users/${p.id}/reset-password`);
    expect(await status(adminCookie, "POST", `/api/users/${p.id}/reset-mfa`)).toBe(200);
    const { temporaryPassword } = reset.json();
    const cookie = await w.passwordOnly(p.phone, temporaryPassword);
    const change = { currentPassword: temporaryPassword, newPassword: "another-password" };
    expect(await status(cookie, "POST", "/api/auth/password", change)).toBe(200);
    expect((await setRole(adminCookie, p, "accountant")).json().code).toBe("second_person");
    expect((await setRole(managerCookie, p, "accountant")).statusCode).toBe(200);
  });

  test("آخر مدير عام لا يُوقف، ولو أوقف مديران بعضهما في اللحظة نفسها", async () => {
    const other = await w.addPerson("hq_admin", "company");
    const otherCookie = await w.signIn(other);
    const results = await Promise.all([
      status(adminCookie, "PATCH", `/api/users/${other.id}`, { isActive: false }),
      status(otherCookie, "PATCH", `/api/users/${admin.id}`, { isActive: false }),
    ]);
    expect(results.filter((s) => s === 200)).toHaveLength(1);
    const { rows } = await w.owner.query(
      "select count(*)::int as n from users where role = 'hq_admin' and is_active",
    );
    expect(rows[0].n).toBe(1);
    await w.owner.query("update users set is_active = true where id = $1", [admin.id]);
    adminCookie = await w.signIn(admin);
  });
});

describe("القاعدة تمنع وحدها ما ينساه الكود", () => {
  const actor = (person: Person, role = "branch_manager", place: Partial<Actor> = {}): Actor =>
    actorOf(role, person.id, { branchId: w.najaf.id, branchRegionId: w.south.id, ...place });
  /** عدد الصفوف التي غيرها، أو رفض صريح */
  const setUser = async (as: Actor, id: string, values: Partial<typeof users.$inferInsert>) => {
    try {
      const rows = await w.db.asActor(as, (tx) =>
        tx.update(users).set(values).where(eq(users.id, id)).returning({ id: users.id }),
      );
      return rows.length;
    } catch {
      return "refused";
    }
  };

  test("لا أحد يرفع دوره أو يعدل من فوقه", async () => {
    const byCourier = actor(courier, "courier");
    expect(await setUser(byCourier, courier.id, { fullName: "أنا" })).toBe(0);
    expect(await setUser(byCourier, manager.id, { isActive: false })).toBe(0);
    const byManager = actor(manager);
    expect(await setUser(byManager, manager.id, { fullName: "أنا" })).toBe(0);
    expect(await setUser(byManager, courier.id, { role: "branch_manager" })).toBe("refused");
    expect(await setUser(byManager, courier.id, { fullName: "اسم جديد" })).toBe(1);
  });

  test("الدور لا يقبل نطاقاً لا يناسبه", async () => {
    await expect(
      w.owner.query("update users set role = 'hq_admin' where id = $1", [courier.id]),
    ).rejects.toThrow(/users_role_allows_scope/);
  });

  test("قائمة الأدوار الممنوحة نفسها في الكود والقاعدة", async () => {
    const roles = DEFAULT_ROLES.map(({ key }) => key);
    for (const giver of DEFAULT_ROLES) {
      const { rows } = await w.owner.query(
        `select array_agg(r) filter (where app_can_grant(r)) as granted
         from unnest($1::text[]) r, set_config('app.role', $2, false)`,
        [roles, giver.key],
      );
      expect((rows[0].granted ?? []).sort()).toEqual(
        roles.filter((role) => canGrantRole(giver, role)).sort(),
      );
    }
  });

  test("أسرار الدخول والجلسات لا يقرؤها أي مستخدم، ولا الإدارة العامة", async () => {
    const boss = actor(admin, "hq_admin", { scope: "company", branchId: null });
    for (const table of [
      "user_secrets",
      "sessions",
      "recovery_codes",
      "known_devices",
      "login_throttle",
    ]) {
      const { rowCount } = await w.db.asActor(boss, (tx) =>
        tx.execute(sql`select * from ${sql.identifier(table)}`),
      );
      expect(rowCount).toBe(0);
    }
    expect(await w.db.asSystem((tx) => tx.select().from(userSecrets))).not.toHaveLength(0);
  });

  test("من ليس له دور عندنا لا يرى الموظفين، ولو قال إن نطاقه الشركة", async () => {
    for (const as of [
      { ...actor(admin, "hq_admin", { scope: "company", branchId: null }), role: "removed" },
      { ...actor(courier, "courier"), role: "removed" },
    ]) {
      const seen = await w.db.asActor(as, (tx) => tx.select({ id: users.id }).from(users));
      expect(seen).toEqual([{ id: as.id }]);
      const stations = await w.db.asActor(as, (tx) => tx.execute(sql`select * from stations`));
      expect(stations.rowCount).toBe(0);
    }
  });

  test("لا يكتب أحد في السجل باسم غيره أو في سجل فرع آخر", async () => {
    const write = (values: Partial<typeof auditLog.$inferInsert>) =>
      w.db.asActor(actor(manager), (tx) =>
        tx.insert(auditLog).values({ action: "branch.updated", actorId: manager.id, ...values }),
      );
    await expect(write({ actorId: admin.id, branchId: w.najaf.id })).rejects.toThrow();
    await expect(write({ branchId: w.mosul.id })).rejects.toThrow();
    await expect(write({ branchId: w.najaf.id })).resolves.toBeTruthy();
  });

  test("السجل لمن يملك صلاحيته، ولو كان في فرعه", async () => {
    const readAudit = (as: Actor) => w.db.asActor(as, (tx) => tx.select().from(auditLog));
    expect(await readAudit(actor(courier, "courier"))).toHaveLength(0);
    expect(await readAudit(actor(manager))).not.toHaveLength(0);
  });

  test("المدقق نطاقه الشركة ولا يكتب شيئاً فيها", async () => {
    const auditor = await w.addPerson("auditor", "company");
    const as = actor(auditor, "auditor", { scope: "company", branchId: null });
    for (const table of ["branches", "regions"]) {
      const { rowCount } = await w.db.asActor(as, (tx) =>
        tx.execute(sql`update ${sql.identifier(table)} set is_active = false`),
      );
      expect(rowCount).toBe(0);
    }
  });

  test("السيرفر يرفض العمل بحساب المالك", async () => {
    await expect(
      buildApp({
        NODE_ENV: "test",
        APP_OLDEST: 1,
        APP_NEWEST: 1,
        DATABASE_URL: OWNER_URL,
        SECRETS_KEYS: [Buffer.alloc(32)],
        WEB_ORIGIN: ORIGIN,
        PORT: 0,
        DB_POOL_SIZE: 2,
        HOST: "127.0.0.1",
        TRUST_PROXY: "",
        WEBHOOKS_LOCAL: false,
        TRAINING: false,
        FILES_DIR: "",
        PHOTOS_DIR: "",
        BUCKET_REGION: "auto",
        MESSAGES: "off",
        SIGN_IN_CODES: "on",
        PUSH: "off" as const,
        BACKGROUND: false,
        ASSISTANT: "off" as const,
      }),
    ).rejects.toThrow(/limited dahab_app account/);
  });
});

test("صفحة التاجر لا تكتب في لوحتنا، ولوحتنا لا تكتب في تطبيقه، والهاتف بلا عنوان صفحة", async () => {
  const from = async (url: string, origin?: string) =>
    (
      await w.app.inject({
        method: "POST",
        url,
        payload: {},
        headers: origin ? { origin } : {},
      })
    ).statusCode;
  const [ours, theirs] = ["/api/auth/login", "/api/merchant-app/auth/login"];
  const carriers = "/api/carrier-app/auth/login";
  expect(await from(ours, MERCHANT_ORIGIN)).toBe(403);
  expect(await from(ours, PORTAL_ORIGIN)).toBe(403);
  expect(await from(theirs, ORIGIN)).toBe(403);
  expect(await from(theirs, COURIER_ORIGIN)).toBe(403);
  expect(await from(ours, CARRIERS_ORIGIN)).toBe(403);
  expect(await from(theirs, CARRIERS_ORIGIN)).toBe(403);
  for (const origin of [ORIGIN, PORTAL_ORIGIN]) expect(await from(carriers, origin)).toBe(403);
  // وصل إلى الفحص التالي: الطلب ناقص
  expect(await from(ours, ORIGIN)).toBe(422);
  expect(await from(ours, COURIER_ORIGIN)).toBe(422);
  expect(await from(theirs, MERCHANT_ORIGIN)).toBe(422);
  expect(await from(theirs, PORTAL_ORIGIN)).toBe(422);
  expect(await from(theirs)).toBe(422);
  expect(await from(carriers, CARRIERS_ORIGIN)).toBe(422);
});

describe("مدخلات غريبة", () => {
  test("رقم أكبر من حد القاعدة مرفوض بوضوح", async () => {
    const big = 99_999_999_999;
    expect(await status(adminCookie, "PATCH", `/api/branches/${big}`, { name: "تجربة" })).toBe(422);
    for (const url of ["users", "audit", "shipments", "merchants", "overview"]) {
      expect(await status(adminCookie, "GET", `/api/${url}?branchId=${big}`)).toBe(422);
    }
  });

  test("اختيار شيء غير موجود، وتعديل بلا أي حقل: جواب واضح لا عطل", async () => {
    const floor = { kind: "delivery", governorate: "basra", isCenter: true, minFee: 3000 };
    const nowhere = { ...floor, originBranchId: 2_147_483_647 };
    expect(await status(adminCookie, "PUT", "/api/price-floors", nowhere)).toBe(422);
    const merchant = { name: "متجر", phone: "07809999999", branchId: w.najaf.id };
    const rest = { address: null, goodsType: null, allowOpen: true };
    const opened = await w.call(adminCookie, "POST", "/api/merchants", { ...merchant, ...rest });
    const store = { name: "الرئيسي", branchId: w.najaf.id, address: null };
    const made = await w.call(
      adminCookie,
      "POST",
      `/api/merchants/${opened.json().id}/stores`,
      store,
    );
    expect(await status(adminCookie, "PATCH", `/api/stores/${made.json().id}`, {})).toBe(200);
  });

  test("المحارف المخفية تُنظف، والاسم المكون منها وحدها مرفوض", async () => {
    const res = await w.call(adminCookie, "POST", "/api/regions", {
      name: "إقليم\u0000 \u200bجديد\u202e",
    });
    expect(res.statusCode).toBe(201);
    const { rows } = await w.owner.query("select name from regions where id = $1", [res.json().id]);
    expect(rows[0].name).toBe("إقليم جديد");
    expect(await status(adminCookie, "POST", "/api/regions", { name: "\u200b\u200b\u200b" })).toBe(
      422,
    );
    for (const url of ["users", "merchants", "shipments", "overview/branches"]) {
      expect(await status(adminCookie, "GET", `/api/${url}?q=%00a`)).toBe(200);
    }
  });
});

describe("إيقاف الإقليم", () => {
  test("لا يتوقف وفيه فروع تعمل، وبعد إيقافه لا يدخل مديره ولا يُضاف إليه شيء", async () => {
    const url = `/api/regions/${w.north.id}`;
    const boss = await w.addPerson("region_manager", "region", { regionId: w.north.id });
    const cookie = await w.signIn(boss);
    const refused = await w.call(adminCookie, "PATCH", url, { isActive: false });
    expect(refused.json()).toMatchObject({ code: "region_in_use" });

    const mosul = `/api/branches/${w.mosul.id}`;
    await w.call(adminCookie, "PATCH", mosul, { isActive: false, closeReason: "انتقل العمل" });
    expect(await status(adminCookie, "PATCH", url, { isActive: false })).toBe(200);
    expect(await status(cookie, "GET", "/api/auth/me")).toBe(401);
    await expect(w.passwordOnly(boss.phone)).rejects.toThrow(/إقليمك متوقف/);

    expect(await status(adminCookie, "PATCH", mosul, { isActive: true })).toBe(422);
    const branch = {
      code: "DHK",
      name: "دهوك",
      governorate: "duhok",
      phone: "",
      address: "",
      stage: "working",
    };
    const into = { ...branch, regionId: w.north.id };
    expect(await status(adminCookie, "POST", "/api/branches", into)).toBe(422);
    const person = {
      fullName: "مدير جديد",
      phone: "07819999999",
      role: "region_manager",
      scope: "region",
      regionId: w.north.id,
      branchId: null,
    };
    expect(await status(adminCookie, "POST", "/api/users", person)).toBe(422);
    expect(await actions(String(w.north.id))).toContain("region.updated");
  });
});
