import { describe, expect, test } from "vitest";
import {
  canGrant,
  GRANTABLE_ROLES,
  normalizeIraqiMobile,
  type Placement,
  ROLE_SCOPES,
  ROLES,
  type TargetPlacement,
} from "../src/index.ts";

const inBranch = (role: Placement["role"], branchId: number, region: number): TargetPlacement => ({
  role,
  scope: "branch",
  regionId: null,
  branchId,
  branchRegionId: region,
});
const company = (role: Placement["role"]): TargetPlacement => ({
  role,
  scope: "company",
  regionId: null,
  branchId: null,
  branchRegionId: null,
});

describe("منح الأدوار", () => {
  test("كل دور له نطاق مسموح واحد على الأقل", () => {
    for (const role of ROLES) expect(ROLE_SCOPES[role].length).toBeGreaterThan(0);
  });

  test("لا أحد غير الإدارة العامة يمنح دوره أو دوراً إدارياً أعلى", () => {
    for (const role of ROLES.filter((r) => r !== "hq_admin")) {
      expect(GRANTABLE_ROLES[role]).not.toContain(role);
      expect(GRANTABLE_ROLES[role]).not.toContain("hq_admin");
      expect(GRANTABLE_ROLES[role]).not.toContain("region_manager");
    }
  });

  test("مدير الفرع يمنح داخل فرعه فقط", () => {
    const manager = inBranch("branch_manager", 1, 10);
    expect(canGrant(manager, inBranch("courier", 1, 10))).toBe(true);
    expect(canGrant(manager, inBranch("courier", 2, 10))).toBe(false);
    expect(canGrant(manager, inBranch("branch_manager", 1, 10))).toBe(false);
    expect(canGrant(manager, company("accountant"))).toBe(false);
  });

  test("مدير الإقليم يمنح داخل فروع إقليمه فقط", () => {
    const manager: Placement = {
      role: "region_manager",
      scope: "region",
      regionId: 10,
      branchId: null,
    };
    expect(canGrant(manager, inBranch("branch_manager", 1, 10))).toBe(true);
    expect(canGrant(manager, inBranch("branch_manager", 3, 20))).toBe(false);
    expect(canGrant(manager, company("support"))).toBe(false);
  });

  test("فرع بلا إقليم لا يتبع أي مدير إقليم", () => {
    const manager: Placement = {
      role: "region_manager",
      scope: "region",
      regionId: null,
      branchId: null,
    };
    expect(canGrant(manager, { ...inBranch("courier", 1, 0), branchRegionId: null })).toBe(false);
  });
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
