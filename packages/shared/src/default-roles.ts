/** الأدوار الأحد عشر التي تبدأ بها الشركة. تدخل القاعدة أول مرة فقط، ثم تُعدّل من شاشة الأدوار */
import { type Permission, type Scope, SYSTEM_PERMISSION } from "./access.ts";

export interface RoleDefinition {
  key: string;
  label: string;
  hint: string;
  scopes: readonly Scope[];
  permissions: readonly Permission[];
  grants: readonly string[];
  requiresMfa: boolean;
  /** موظف في الشركة. التاجر والشريك طرفان خارجيان ولا يريان بياناتها الداخلية */
  isStaff: boolean;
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
  "shipments.follow_up",
  "shipments.resolve",
  "money.read",
  "cash.approve",
  "payouts.approve",
  "payouts.approve_large",
  "early_pay.request",
  "differences.decide",
  "cases.work",
  "cases.decide",
  "compensations.propose",
  "compensations.approve",
  "exports.approve",
];
const BRANCH_TEAM = ["supervisor", "operations", "accountant", "support", "courier", "merchant"];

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
      "branches.write",
      "work_rules.write",
      "prices.write",
      "early_pay.decide",
      "exports.phones",
      SYSTEM_PERMISSION,
    ],
    grants: [],
    requiresMfa: true,
    isStaff: true,
  },
  {
    key: "region_manager",
    label: "مدير إقليم",
    hint: "يدير فروع إقليمه وموظفيها.",
    scopes: ["region"],
    permissions: REGION_MANAGER,
    grants: ["branch_manager", ...BRANCH_TEAM],
    requiresMfa: true,
    isStaff: true,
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
    ],
    grants: BRANCH_TEAM,
    requiresMfa: true,
    isStaff: true,
  },
  {
    key: "supervisor",
    label: "مشرف عمليات",
    hint: "يوزع الشحنات على المندوبين، ويشهد على إقفالهم، ويدير المخزن.",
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
    isStaff: true,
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
    isStaff: true,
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
    ],
    grants: [],
    requiresMfa: true,
    isStaff: true,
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
      "cases.work",
      "compensations.propose",
    ],
    grants: [],
    requiresMfa: false,
    isStaff: true,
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
    isStaff: true,
  },
  {
    key: "merchant",
    label: "تاجر",
    hint: "يعمل من تطبيق التاجر وبوابته.",
    scopes: ["branch"],
    permissions: [],
    grants: [],
    requiresMfa: false,
    isStaff: false,
  },
  {
    key: "partner",
    label: "شريك",
    hint: "يرتبط بالمنظومة ويرى حسابه فقط.",
    scopes: ["company"],
    permissions: [],
    grants: [],
    requiresMfa: false,
    isStaff: false,
  },
  {
    key: "auditor",
    label: "مدقق",
    hint: "يطّلع على العمل والسجل، ولا يمس بيانات العمل.",
    scopes: ["company", "region", "branch"],
    permissions: [...EVERY_STAFF, "users.read", "audit.read", "prices.read", "money.read"],
    grants: [],
    requiresMfa: true,
    isStaff: true,
  },
];
