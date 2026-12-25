/**
 * الأدوار تحدد ما يفعله المستخدم، والنطاق يحدد ما يراه.
 * كل فحص صلاحية في السيرفر والواجهة يمر من هذا الملف.
 */

export const ROLES = [
  "hq_admin",
  "region_manager",
  "branch_manager",
  "operations",
  "accountant",
  "support",
  "courier",
  "merchant",
  "partner",
  "auditor",
] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  hq_admin: "الإدارة العامة",
  region_manager: "مدير إقليم",
  branch_manager: "مدير فرع",
  operations: "عمليات ومخزن",
  accountant: "محاسب",
  support: "متابعة ودعم",
  courier: "مندوب أو سائق",
  merchant: "تاجر",
  partner: "وكيل أو شريك",
  auditor: "مدقق",
};

export const ROLE_HINTS: Record<Role, string> = {
  hq_admin: "يدير الشركة كلها: الفروع والأدوار والأسعار.",
  region_manager: "يدير فروع إقليمه ومستخدميها.",
  branch_manager: "يدير فرعه وموظفيه فقط.",
  operations: "ينفذ عمل المخزن والتوزيع، ولا يعدل المبالغ.",
  accountant: "يستلم النقد ويعد الدفعات، ولا يغير حالة شحنة.",
  support: "يتابع الشحنات المتعثرة، ولا يقبض ولا يدفع.",
  courier: "يعمل من تطبيق المندوب.",
  merchant: "يعمل من تطبيق التاجر وبوابته.",
  partner: "يرتبط بالمنظومة ويرى حسابه فقط.",
  auditor: "يطّلع فقط، ولا يعدل أي شيء.",
};

export const SCOPES = ["company", "region", "branch"] as const;
export type Scope = (typeof SCOPES)[number];

export const SCOPE_LABELS: Record<Scope, string> = {
  company: "الشركة كلها",
  region: "إقليم",
  branch: "فرع",
};

/** النطاقات المسموحة لكل دور */
export const ROLE_SCOPES: Record<Role, readonly Scope[]> = {
  hq_admin: ["company"],
  region_manager: ["region"],
  branch_manager: ["branch"],
  operations: ["branch"],
  accountant: ["branch", "region", "company"],
  support: ["branch", "region", "company"],
  courier: ["branch"],
  merchant: ["branch"],
  partner: ["company"],
  auditor: ["company", "region", "branch"],
};

/** الأدوار الإدارية والمالية: التحقق بخطوتين إلزامي لها */
export const MFA_REQUIRED_ROLES: readonly Role[] = [
  "hq_admin",
  "region_manager",
  "branch_manager",
  "accountant",
  "auditor",
];
export const requiresMfa = (role: Role): boolean => MFA_REQUIRED_ROLES.includes(role);

export const PERMISSIONS = [
  "dashboard.use",
  "branches.read",
  "branches.write",
  "users.read",
  "users.write",
  "audit.read",
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  hq_admin: PERMISSIONS,
  region_manager: ["dashboard.use", "branches.read", "users.read", "users.write", "audit.read"],
  branch_manager: ["dashboard.use", "branches.read", "users.read", "users.write", "audit.read"],
  operations: ["dashboard.use", "branches.read"],
  accountant: ["dashboard.use", "branches.read"],
  support: ["dashboard.use", "branches.read"],
  courier: [],
  merchant: [],
  partner: [],
  auditor: ["dashboard.use", "branches.read", "users.read", "audit.read"],
};

export function can(role: Role, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}

const BRANCH_TEAM: readonly Role[] = ["operations", "accountant", "support", "courier", "merchant"];

/** الأدوار التي يستطيع كل دور منحها أو إدارة أصحابها */
export const GRANTABLE_ROLES: Record<Role, readonly Role[]> = {
  hq_admin: ROLES,
  region_manager: ["branch_manager", ...BRANCH_TEAM],
  branch_manager: BRANCH_TEAM,
  operations: [],
  accountant: [],
  support: [],
  courier: [],
  merchant: [],
  partner: [],
  auditor: [],
};

export interface Placement {
  role: Role;
  scope: Scope;
  regionId: number | null;
  branchId: number | null;
}

export interface TargetPlacement extends Placement {
  /** إقليم الفرع المستهدف، إذا كان النطاق فرعاً */
  branchRegionId: number | null;
}

/** هل النطاق المستهدف داخل نطاق المنفذ؟ */
export function scopeContains(
  actor: Omit<Placement, "role">,
  target: Omit<TargetPlacement, "role">,
): boolean {
  if (actor.scope === "company") return true;
  if (actor.scope === "region") {
    if (actor.regionId === null) return false;
    if (target.scope === "region") return target.regionId === actor.regionId;
    return target.scope === "branch" && target.branchRegionId === actor.regionId;
  }
  return actor.branchId !== null && target.scope === "branch" && target.branchId === actor.branchId;
}

/** لا يمنح أحد دوراً أعلى من صلاحيته أو نطاقاً أوسع من نطاقه */
export function canGrant(actor: Placement, target: TargetPlacement): boolean {
  return GRANTABLE_ROLES[actor.role].includes(target.role) && scopeContains(actor, target);
}
