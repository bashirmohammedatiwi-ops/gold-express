import { describe, expect, test } from "vitest";
import {
  attemptSuccess,
  can,
  canGrant,
  DEFAULT_ROLES,
  normalizeIraqiMobile,
  onlyReads,
  type Place,
  type RoleGiver,
  roleAccessChanges,
  roleBody,
  SYSTEM_PERMISSION,
  type TargetPlace,
  todayProgress,
} from "./index.ts";

const defaultRole = (key: string) => {
  const role = DEFAULT_ROLES.find((r) => r.key === key);
  if (!role) throw new Error(`no role ${key}`);
  return role;
};
const holder = (key: string, place: Place): Place & RoleGiver => ({
  ...defaultRole(key),
  ...place,
});
const inBranch = (role: string, branchId: number, region: number | null) => ({
  role,
  scope: "branch" as const,
  regionId: null,
  branchId,
  branchRegionId: region,
});
const COMPANY: TargetPlace = {
  scope: "company",
  regionId: null,
  branchId: null,
  branchRegionId: null,
};

describe("الأدوار", () => {
  test("الأدوار الأولى تمر بشروط شاشة الأدوار نفسها، عدا دور الإدارة العامة", () => {
    for (const role of DEFAULT_ROLES) {
      expect(roleBody.safeParse(role).success).toBe(!can(role, SYSTEM_PERMISSION));
    }
    expect(DEFAULT_ROLES.filter((r) => can(r, SYSTEM_PERMISSION)).map((r) => r.key)).toEqual([
      "hq_admin",
    ]);
  });

  test("صلاحية حساسة تفرض التحقق بخطوتين", () => {
    const role = { ...defaultRole("operations"), permissions: ["prices.write"] };
    expect(roleBody.safeParse(role).success).toBe(false);
    expect(roleBody.safeParse({ ...role, requiresMfa: true }).success).toBe(true);
  });

  test("لا دور يمنح نفسه أو دوراً أعلى منه", () => {
    for (const role of DEFAULT_ROLES) {
      for (const above of [role.key, "hq_admin", "region_manager"]) {
        expect(role.grants).not.toContain(above);
      }
    }
  });

  test("مدير الفرع يمنح داخل فرعه فقط", () => {
    const manager = holder("branch_manager", { scope: "branch", regionId: null, branchId: 1 });
    expect(canGrant(manager, inBranch("courier", 1, 10))).toBe(true);
    expect(canGrant(manager, inBranch("courier", 2, 10))).toBe(false);
    expect(canGrant(manager, inBranch("branch_manager", 1, 10))).toBe(false);
    expect(canGrant(manager, { ...COMPANY, role: "accountant" })).toBe(false);
  });

  test("مدير الإقليم يمنح داخل فروع إقليمه فقط", () => {
    const manager = holder("region_manager", { scope: "region", regionId: 10, branchId: null });
    expect(canGrant(manager, inBranch("branch_manager", 1, 10))).toBe(true);
    expect(canGrant(manager, inBranch("branch_manager", 3, 20))).toBe(false);
    expect(canGrant(manager, { ...COMPANY, role: "support" })).toBe(false);
  });

  test("فرع بلا إقليم لا يتبع أي مدير إقليم", () => {
    const manager = holder("region_manager", { scope: "region", regionId: null, branchId: null });
    expect(canGrant(manager, inBranch("courier", 1, null))).toBe(false);
  });
});

test("رقما التسليم، وشرطة حين لا يوجد ما يُقاس", () => {
  expect(todayProgress({ outForDelivery: 20, deliveredOfOut: 15 })).toBe(0.75);
  expect(todayProgress({ outForDelivery: 0, deliveredOfOut: 0 })).toBeNull();
  expect(attemptSuccess({ delivered: 3, failed: 1 })).toBe(0.75);
  expect(attemptSuccess({ delivered: 0, failed: 0 })).toBeNull();
});

test.each([
  ["07701234567", "07701234567"],
  ["+964 770 123 4567", "07701234567"],
  ["009647701234567", "07701234567"],
  ["٠٧٧٠١٢٣٤٥٦٧", "07701234567"],
  ["7701234567", "07701234567"],
  ["0770123456", null],
  ["066123456", null],
  ["abc", null],
])("توحيد الرقم %s", (input, expected) => {
  expect(normalizeIraqiMobile(input)).toBe(expected);
});

test("معاينة التعديل تفصل المنح والنطاق والصلاحيات وتستبعد الترتيب", () => {
  const before = defaultRole("branch_manager");
  const next = {
    permissions: [...before.permissions].reverse().filter((p) => p !== "users.write"),
    scopes: ["branch", "region"] as const,
    grants: [...before.grants.filter((key) => key !== "operations"), "auditor"],
  };
  expect(roleAccessChanges(before, next)).toEqual({
    added: { permissions: [], scopes: ["region"], grants: ["auditor"] },
    removed: { permissions: ["users.write"], scopes: [], grants: ["operations"] },
  });
});

test("التصنيف للقراءة فقط يتغير عند إضافة صلاحية تنفيذية", () => {
  expect(onlyReads({ permissions: ["dashboard.use", "shipments.read"] })).toBe(true);
  expect(onlyReads({ permissions: ["dashboard.use", "shipments.read", "users.write"] })).toBe(
    false,
  );
});
