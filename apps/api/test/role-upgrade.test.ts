/** ماذا يصل الأدوار الأصلية حين تُنشر نسخة جديدة على نظام يعمل */
import {
  DEFAULT_ROLES,
  missingDefaultPermissions,
  type Permission,
  type Role,
  type RoleDefinition,
} from "@dahab/shared";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { upgradeDefaultRoles } from "../src/db/default-roles.ts";
import { createWorld, type World } from "./world.ts";

let w: World;
let admin: string;
beforeAll(async () => {
  w = await createWorld();
  admin = await w.signIn(await w.addPerson("hq_admin", "company"));
});
afterAll(async () => {
  await reset();
  await w.close();
});

const deploy = (definitions = DEFAULT_ROLES) =>
  w.db.asSystem((tx) => upgradeDefaultRoles(tx, definitions));
/** النسخة التالية من الكود: دور المدقق فيها كما نكتبه */
const nextVersion = (change: Partial<RoleDefinition>) =>
  DEFAULT_ROLES.map((role) => (role.key === "auditor" ? { ...role, ...change } : role));
const auditorNow = DEFAULT_ROLES.find(({ key }) => key === "auditor") as RoleDefinition;
const reset = () =>
  w.owner.query(
    `update roles set label = $1, hint = $2, permissions = $3, grants = '{}', requires_mfa = true,
       offered = jsonb_set(offered, '{permissions}', $4::jsonb) where key = 'auditor'`,
    [
      auditorNow.label,
      auditorNow.hint,
      auditorNow.permissions,
      JSON.stringify(auditorNow.permissions),
    ],
  );
beforeEach(async () => {
  await deploy();
  await reset();
});

const auditor = async () =>
  ((await w.call(admin, "GET", "/api/roles")).json() as Role[]).find(
    ({ key }) => key === "auditor",
  ) as Role;
const saveAuditor = async (change: Partial<Role>) => {
  const { label, hint, scopes, permissions, grants, requiresMfa } = await auditor();
  const body = { label, hint, scopes, permissions, grants, requiresMfa, ...change };
  const saved = await w.call(admin, "PUT", "/api/roles/auditor", body);
  expect(saved.statusCode, saved.body).toBe(200);
};
const logged = async () => {
  const { rows } = await w.owner.query(
    "select before, after, actor_name from audit_log where action = 'role.upgraded' order by id",
  );
  return rows;
};
const with_ = (...more: Permission[]) => [...auditorNow.permissions, ...more];

test.each([true, false])(
  "تستعيد الإدارة العامة الإعلانات حتى مع تطابق المرجع (غياب المرجع: %s)",
  async (legacy) => {
    const announcements = () => w.call(admin, "GET", "/api/announcements");
    const before = (await logged()).length;
    try {
      await w.owner.query(
        `update roles set permissions = array_remove(permissions, 'messages.manage'),
       offered = case when $1::boolean then null else offered end where key = 'hq_admin'`,
        [legacy],
      );
      expect((await announcements()).statusCode).toBe(403);
      await deploy();
      const result = await announcements();
      expect(result.statusCode, result.body).toBe(200);
      const { rows } = await w.owner.query("select permissions from roles where key = 'hq_admin'");
      expect(rows[0].permissions).toEqual(
        DEFAULT_ROLES.find(({ key }) => key === "hq_admin")?.permissions,
      );
      await deploy();
      expect(await logged()).toHaveLength(before + 1);
    } finally {
      await deploy();
    }
  },
);

test("صلاحية جديدة في الكود تصل الدور، وما نزعته الإدارة لا يعود، وما أضافته يبقى", async () => {
  await saveAuditor({
    permissions: [...auditorNow.permissions.filter((p) => p !== "money.read"), "tickets.work"],
  });
  const before = (await logged()).length;
  await deploy(nextVersion({ permissions: with_("cases.work") }));
  const { permissions } = await auditor();
  expect(permissions).toContain("cases.work");
  expect(permissions).toContain("tickets.work");
  expect(permissions).not.toContain("money.read");
  const entries = await logged();
  expect(entries).toHaveLength(before + 1);
  expect(entries.at(-1)).toMatchObject({ actor_name: null });
  expect(entries.at(-1).after.permissions).toContain("فتح القضايا والعمل عليها");
});

test("النسخة نفسها مرتين لا تغير شيئاً ولا تكتب سجلاً", async () => {
  const version = nextVersion({ permissions: with_("cases.work") });
  await deploy(version);
  const [role, before] = [await auditor(), (await logged()).length];
  await deploy(version);
  expect(await auditor()).toEqual(role);
  expect(await logged()).toHaveLength(before);
});

test("ما سحبه الكود من دور يُسحب منه", async () => {
  await deploy(
    nextVersion({ permissions: auditorNow.permissions.filter((p) => p !== "audit.read") }),
  );
  expect((await auditor()).permissions).not.toContain("audit.read");
});

test("اسم غيّرته الإدارة يبقى، ونص لم تغيّره يأخذ الجديد", async () => {
  await saveAuditor({ label: "الرقابة" });
  await deploy(nextVersion({ label: "مدقق الحسابات", hint: "يقرأ ولا يغيّر شيئاً." }));
  expect(await auditor()).toMatchObject({ label: "الرقابة", hint: "يقرأ ولا يغيّر شيئاً." });
});

test("صلاحية حساسة تفرض التحقق بخطوتين على من لم يكن يلزمه", async () => {
  await w.owner.query("update roles set requires_mfa = false where key = 'operations'");
  await deploy(
    DEFAULT_ROLES.map((role) =>
      role.key === "operations"
        ? { ...role, permissions: [...role.permissions, "cash.receive"] }
        : role,
    ),
  );
  const { rows } = await w.owner.query("select requires_mfa from roles where key = 'operations'");
  expect(rows[0].requires_mfa).toBe(true);
  await deploy();
  await w.owner.query("update roles set requires_mfa = false where key = 'operations'");
});

test("أول ترقية لدور قديم تحفظ ما سحبته الإدارة وما أضافته من صلاحيات ومنح ونطاقات", async () => {
  const version = nextVersion({ grants: ["branch_manager"] });
  const original = await auditor();
  await saveAuditor({
    permissions: with_("tickets.work").filter((p) => p !== "money.read"),
    grants: ["operations"],
    scopes: original.scopes.filter((scope) => scope !== "region"),
  });
  try {
    await w.owner.query("update roles set offered = null where key = 'auditor'");
    const edited = await auditor();
    expect(edited.permissions).not.toContain("money.read");
    expect(edited.permissions).toContain("tickets.work");
    expect(edited.scopes).not.toContain("region");
    await deploy(version);
    expect(await auditor()).toEqual(edited);
    expect(missingDefaultPermissions(await auditor())).toEqual(["money.read"]);
    await deploy(version);
    expect(await auditor()).toEqual(edited);
    await deploy(nextVersion({ grants: ["branch_manager"], permissions: with_("cases.work") }));
    const upgraded = await auditor();
    expect(upgraded.permissions).toContain("cases.work");
    expect(upgraded.permissions).not.toContain("money.read");
    expect(upgraded.grants).toEqual(["operations"]);
    expect(upgraded.scopes).toEqual(edited.scopes);
  } finally {
    await saveAuditor({ scopes: original.scopes, grants: original.grants });
  }
});

test("إضافة نطاق جديد تُسجل ولا تعيد نطاقاً آخر حذفته الإدارة", async () => {
  const original = await auditor();
  try {
    await deploy(nextVersion({ scopes: ["company", "region"] }));
    await saveAuditor({ scopes: ["company"] });
    const before = (await logged()).length;
    await deploy();
    expect((await auditor()).scopes).toEqual(["company", "branch"]);
    const entries = await logged();
    expect(entries).toHaveLength(before + 1);
    expect(entries.at(-1).after.scopes).toBeDefined();
  } finally {
    await saveAuditor({ scopes: original.scopes });
  }
});

test("دور جديد يدخل بنطاقاته، ولو أعطت الإدارة اسمه لدور أضافته", async () => {
  const mine = { ...(await auditor()), label: "قارئ", permissions: ["dashboard.use"] };
  const { label, hint, scopes, permissions, grants, requiresMfa } = mine;
  await w.call(admin, "POST", "/api/roles", {
    label,
    hint,
    scopes,
    permissions,
    grants,
    requiresMfa,
  });
  await deploy([...DEFAULT_ROLES, { ...auditorNow, key: "reader", label: "قارئ" }]);
  const roles = (await w.call(admin, "GET", "/api/roles")).json() as Role[];
  expect(roles.find(({ key }) => key === "reader")).toMatchObject({
    label: "قارئ (دور النظام)",
    scopes: ["company", "region", "branch"],
  });
  await w.owner.query("delete from role_scopes where role = 'reader'");
  await w.owner.query("delete from roles where key = 'reader'");
});
