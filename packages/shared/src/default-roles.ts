/** الأدوار التي تبدأ بها الشركة. تُعدّل من شاشة الأدوار، ويصلها جديد كل نسخة مع الترحيل */
import { type Permission, type Scope, SYSTEM_PERMISSION } from "./access.ts";

export interface RoleDefinition {
  key: string;
  label: string;
  hint: string;
  scopes: readonly Scope[];
  permissions: readonly Permission[];
  grants: readonly string[];
  requiresMfa: boolean;
}

const EVERY_STAFF: readonly Permission[] = [
  "dashboard.use",
  "branches.read",
  "merchants.read",
  "shipments.read",
];
const REGION_MANAGER: readonly Permission[] = [
  ...EVERY_STAFF,
  "users.read",
  "users.write",
  "audit.read",
  "merchants.write",
  "stations.write",
  "prices.read",
  "shipments.write",
  "shipments.cancel",
  "pickups.approve",
  "shipments.follow_up",
  "shipments.resolve",
  "money.read",
  "cash.approve",
  "payouts.approve",
  "payouts.approve_large",
  "early_pay.request",
  "advances.request",
  "differences.decide",
  "tickets.work",
  "messages.manage",
  "cases.work",
  "cases.decide",
  "compensations.propose",
  "compensations.approve",
  "exports.approve",
];
const BRANCH_TEAM = ["supervisor", "operations", "accountant", "support", "data_entry", "courier"];

export const DEFAULT_ROLES: readonly RoleDefinition[] = [
  {
    key: "hq_admin",
    label: "الإدارة العامة",
    hint: "يدير الشركة كلها: الفروع والأدوار والأسعار.",
    scopes: ["company"],
    permissions: [
      ...REGION_MANAGER,
      "agreements.propose",
      "agreements.approve",
      "partners.write",
      "branches.write",
      "work_rules.write",
      "prices.write",
      "early_pay.decide",
      "advances.decide",
      "merchant_teams.stop",
      "exports.phones",
      "openings.approve",
      SYSTEM_PERMISSION,
    ],
    grants: [],
    requiresMfa: true,
  },
  {
    key: "region_manager",
    label: "مدير إقليم",
    hint: "يدير فروع إقليمه وموظفيها.",
    scopes: ["region"],
    permissions: REGION_MANAGER,
    grants: ["branch_manager", ...BRANCH_TEAM],
    requiresMfa: true,
  },
  {
    key: "branch_manager",
    label: "مدير فرع",
    hint: "يدير فرعه وموظفيه فقط.",
    scopes: ["branch"],
    permissions: [
      ...REGION_MANAGER,
      "agreements.propose",
      "agreements.approve",
      "shipments.store",
      "shipments.force_deliver",
      "couriers.witness",
      "couriers.supervise",
      "openings.sign",
    ],
    grants: BRANCH_TEAM,
    requiresMfa: true,
  },
  {
    key: "supervisor",
    label: "مشرف عمليات",
    hint: "يوزع الشحنات على المندوبين، ويشهد على رجوعهم، ويدير المخزن.",
    scopes: ["branch"],
    permissions: [
      ...EVERY_STAFF,
      "users.read",
      "shipments.write",
      "shipments.cancel",
      "shipments.store",
      "couriers.witness",
      "couriers.supervise",
      "cases.work",
    ],
    grants: [],
    requiresMfa: false,
  },
  {
    key: "operations",
    label: "عمليات ومخزن",
    hint: "ينفذ عمل المخزن والتوزيع، ولا يعدل المبالغ.",
    scopes: ["branch"],
    permissions: [
      ...EVERY_STAFF,
      "shipments.write",
      "shipments.cancel",
      "shipments.store",
      "couriers.witness",
      "cases.work",
    ],
    grants: [],
    requiresMfa: false,
  },
  {
    key: "accountant",
    label: "محاسب",
    hint: "يستلم النقد ويعد الدفعات، ولا يغير حالة شحنة.",
    scopes: ["branch", "region", "company"],
    permissions: [
      ...EVERY_STAFF,
      "prices.read",
      "couriers.witness",
      "cash.receive",
      "payouts.prepare",
      "payouts.approve",
      "cases.work",
      "openings.prepare",
      "openings.check",
    ],
    grants: [],
    requiresMfa: true,
  },
  {
    key: "general_accountant",
    label: "محاسب عام",
    hint: "يستلم توريد الفروع، ويراجع المركز المالي والأرباح وحساب كل فرع.",
    scopes: ["company"],
    // لا يشهد على مندوب ولا يعدّ نقده، فيرى المركز المالي حتى آخر يوم وصل توريده
    permissions: [...EVERY_STAFF, "prices.read", "money.read", "cash.receive"],
    grants: [],
    requiresMfa: true,
  },
  {
    key: "support",
    label: "متابعة ودعم",
    hint: "يتابع الشحنات المتعثرة، ولا يقبض ولا يدفع.",
    scopes: ["branch", "region", "company"],
    permissions: [
      ...EVERY_STAFF,
      "shipments.cancel",
      "shipments.follow_up",
      "tickets.work",
      "merchant_teams.stop",
      "cases.work",
      "compensations.propose",
    ],
    grants: [],
    requiresMfa: false,
  },
  {
    key: "data_entry",
    label: "إدخال شحنات",
    hint: "يكتب شحنات التجار ويرفع ملفاتهم، ولا يرى نقداً ولا دفعات.",
    scopes: ["branch"],
    permissions: [...EVERY_STAFF, "shipments.write"],
    grants: [],
    requiresMfa: false,
  },
  {
    key: "courier",
    label: "مندوب أو سائق",
    hint: "يعمل من تطبيق المندوب.",
    scopes: ["branch"],
    // ينفذ عملياته بالمسح. قراءة مهامه تأتي مع تطبيقه
    permissions: ["shipments.carry"],
    grants: [],
    requiresMfa: false,
  },
  {
    key: "auditor",
    label: "مدقق",
    hint: "يطّلع على العمل والسجل، ولا يمس بيانات العمل.",
    scopes: ["company", "region", "branch"],
    permissions: [...EVERY_STAFF, "users.read", "audit.read", "prices.read", "money.read"],
    grants: [],
    requiresMfa: true,
  },
  {
    key: "executive",
    label: "إدارة عليا للاطلاع",
    hint: "يتابع التقارير وخريطة العمل والشحنات والتجار، ولا يغيّر شيئاً.",
    scopes: ["company", "region"],
    // users.read لتقارير المندوبين والموظفين. onlyReads يرفض منه كل كتابة
    permissions: [...EVERY_STAFF, "users.read", "money.read"],
    grants: [],
    requiresMfa: true,
  },
];

/** فروق للمراجعة فقط، فقد تكون الإدارة قد سحبت الصلاحية عمداً. */
export function missingDefaultPermissions(
  role: Pick<RoleDefinition, "key" | "permissions">,
): Permission[] {
  if (role.key === "hq_admin") return [];
  const definition = DEFAULT_ROLES.find(({ key }) => key === role.key);
  return (
    definition?.permissions.filter((permission) => !role.permissions.includes(permission)) ?? []
  );
}

type RoleAccess = Pick<RoleDefinition, "permissions" | "scopes" | "grants">;

/** معاينة فقط. إعادة ترتيب الخيارات لا تغيّر صلاحيات أحد. */
export function roleAccessChanges(before: RoleAccess, after: RoleAccess) {
  const difference = (from: RoleAccess, other: RoleAccess) => ({
    permissions: from.permissions.filter((value) => !other.permissions.includes(value)),
    scopes: from.scopes.filter((value) => !other.scopes.includes(value)),
    grants: from.grants.filter((value) => !other.grants.includes(value)),
  });
  return { added: difference(after, before), removed: difference(before, after) };
}
