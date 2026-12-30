/**
 * الدور يحدد ما يفعله المستخدم، والنطاق يحدد ما يراه.
 * الأدوار بيانات في القاعدة تُضاف وتُعدّل من شاشة الأدوار. الصلاحيات وحدها ثابتة، لأن الكود يفحصها بالاسم.
 */

export const SCOPES = ["company", "region", "branch"] as const;
export type Scope = (typeof SCOPES)[number];

export const SCOPE_LABELS: Record<Scope, string> = {
  company: "الشركة كلها",
  region: "إقليم",
  branch: "فرع",
};

export const STATION_KINDS = ["pickup_point", "hub"] as const;
export type StationKind = (typeof STATION_KINDS)[number];
export const STATION_KIND_LABELS: Record<StationKind, string> = {
  pickup_point: "نقطة استلام",
  hub: "مركز فرز",
};

export const PERMISSION_LABELS = {
  "dashboard.use": "دخول لوحة التحكم",
  "branches.read": "رؤية الفروع والمحطات",
  "branches.write": "فتح الفروع والأقاليم وإيقافها",
  "stations.write": "إضافة المحطات وتعديلها",
  "users.read": "رؤية الموظفين",
  "users.write": "إضافة الموظفين وتعديلهم",
  "audit.read": "سجل التغييرات",
  "merchants.read": "رؤية التجار",
  "merchants.write": "إضافة التجار وتعديلهم",
  "partners.write": "فتح حسابات الشركاء الاستراتيجيين وضبطها",
  "prices.read": "رؤية الأسعار",
  "prices.write": "تحديد الأسعار والمناطق",
  "agreements.propose": "إعداد سعر متفق عليه مع تاجر",
  "agreements.approve": "الموافقة على سعر متفق عليه ضمن أقل سعر مسموح",
  "shipments.read": "رؤية الشحنات",
  "shipments.write": "إضافة الشحنات وتعديلها",
  "shipments.cancel": "إلغاء الشحنة قبل استلامها",
  "shipments.carry": "الاستلام والنقل والتوصيل",
  "shipments.store": "عمل المخزن: الإدخال والوصول والرجوع",
  "pickups.approve": "الموافقة على استلام شحنة عالية القيمة",
  "shipments.follow_up": "متابعة المتعثر وتأكيد الراجع",
  "shipments.resolve": "إعلان الفقدان وتصحيح التسليم",
  "shipments.force_deliver": "التسليم الإجباري",
  "couriers.witness": "الشهادة على رجوع المندوبين وتسجيل نتائجهم",
  "couriers.supervise": "توزيع المندوبين وتمديد الباقي معهم وإجازاتهم",
  "work_rules.write": "أرقام عمل الفروع وعطلها",
  "money.read": "رؤية الحسابات والقيود",
  "cash.receive": "عدّ نقد المندوبين والتوريد واستلامه",
  "cash.approve": "اعتماد التوريد والمصروفات",
  "payouts.prepare": "مراجعة دفعات التجار وتسليمها",
  "payouts.approve": "الموافقة على دفعات التجار ضمن حد الفرع",
  "payouts.approve_large": "الموافقة على دفعات فوق الحد",
  "early_pay.request": "طلب الدفع لتاجر عند التسليم والرجوع عنه",
  "early_pay.decide": "قرار الدفع عند التسليم وسقفه للشركة كلها",
  "advances.request": "طلب سلفة لتاجر مع رأي الفرع",
  "advances.decide": "قرار سلف التجار وحدها للشركة كلها",
  "differences.decide": "قرار النقص والزيادة في النقد",
  "tickets.work": "الرد على تذاكر الدعم",
  "messages.manage": "رسائل الزبائن وإعلانات التجار",
  "merchant_teams.stop": "إيقاف موظف تاجر، وفتح رموز رقمه، بطلب صاحب الحساب",
  "cases.work": "فتح القضايا والعمل عليها",
  "cases.decide": "قرار القضايا وإغلاقها",
  "compensations.propose": "اقتراح تعويض تاجر",
  "compensations.approve": "الموافقة على التعويض ضمن حد الدرجة",
  "exports.approve": "الموافقة على تنزيل فوق حد اليوم",
  "exports.phones": "تنزيل هواتف الزبائن كاملة، بسبب مكتوب",
  "openings.prepare": "تحضير نقل فرع من النظام القديم: ملفاته وعدّه",
  "openings.sign": "توقيع دفعة نقل فرعه",
  "openings.check": "أرقام الإدارة واتصالاتها في نقل الفروع",
  "openings.approve": "الموافقة على نقل فرع وإلغاؤه",
  "system.manage": "إدارة الأدوار وتشغيل الأقسام الاختيارية",
} as const;
export type Permission = keyof typeof PERMISSION_LABELS;
export const PERMISSIONS = Object.keys(PERMISSION_LABELS) as [Permission, ...Permission[]];

/** تُدار من الكود وحده، حتى لا يصنع أحد من الشاشة دوراً يملك النظام كله */
export const SYSTEM_PERMISSION = "system.manage" satisfies Permission;

/** من يملك إحداها يغير ما يخص غيره أو يطّلع على السجل، فالتحقق بخطوتين إلزامي لدوره */
export const SENSITIVE_PERMISSIONS: readonly Permission[] = [
  SYSTEM_PERMISSION,
  "branches.write",
  "work_rules.write",
  "stations.write",
  "users.write",
  "audit.read",
  "merchants.write",
  "partners.write",
  "prices.write",
  "agreements.approve",
  "pickups.approve",
  "shipments.resolve",
  "shipments.force_deliver",
  "cash.receive",
  "cash.approve",
  "payouts.prepare",
  "payouts.approve",
  "payouts.approve_large",
  "early_pay.request",
  "early_pay.decide",
  "advances.request",
  "advances.decide",
  "differences.decide",
  "cases.decide",
  "compensations.approve",
  "exports.approve",
  "exports.phones",
  "openings.prepare",
  "openings.sign",
  "openings.check",
  "openings.approve",
  "messages.manage",
];

export interface PermissionHolder {
  permissions: readonly Permission[];
}
export const can = (who: PermissionHolder, permission: Permission): boolean =>
  who.permissions.includes(permission);

/** يعيد الإدخال الصف المنشأ، فتحتاج الكتابة إلى إحدى صلاحيات رؤية الصف في قاعدة البيانات. */
export const canQuickEnter = (who: PermissionHolder): boolean =>
  can(who, "shipments.write") &&
  (can(who, "shipments.read") || can(who, "shipments.store") || can(who, "shipments.carry"));

/** تُري ولا تفعل. السجل ليس منها: من يراجعه يحفظ بحثه ويطلب هاتفاً باسمه */
const VIEW_PERMISSIONS: readonly Permission[] = [
  "dashboard.use",
  "branches.read",
  "users.read",
  "merchants.read",
  "prices.read",
  "shipments.read",
  "money.read",
];
/** دوره اطلاع فقط: السيرفر يرفض منه كل كتابة إلا على حسابه، والشاشات لا تعرض له زراً */
export const onlyReads = (who: PermissionHolder): boolean =>
  who.permissions.every((permission) => VIEW_PERMISSIONS.includes(permission));

/** يكتب الشحنات ولا يعمل عليها بعد ذلك، فلا يحتاج مجموع نقد */
export const onlyEnters = (who: PermissionHolder): boolean =>
  can(who, "shipments.write") &&
  !can(who, "money.read") &&
  who.permissions.every(
    (permission) => permission === "shipments.write" || VIEW_PERMISSIONS.includes(permission),
  );

/** أين يقف المستخدم */
export interface Place {
  scope: Scope;
  regionId: number | null;
  branchId: number | null;
}

export interface TargetPlace extends Place {
  /** إقليم الفرع المستهدف، إذا كان النطاق فرعاً */
  branchRegionId: number | null;
}

/** هل النطاق المستهدف داخل نطاق المنفذ؟ */
export function scopeContains(actor: Place, target: TargetPlace): boolean {
  if (actor.scope === "company") return true;
  if (actor.scope === "region") {
    if (actor.regionId === null) return false;
    if (target.scope === "region") return target.regionId === actor.regionId;
    return target.scope === "branch" && target.branchRegionId === actor.regionId;
  }
  return actor.branchId !== null && target.scope === "branch" && target.branchId === actor.branchId;
}

export interface RoleGiver extends PermissionHolder {
  /** الأدوار التي يستطيع منحها أو إدارة أصحابها */
  grants: readonly string[];
}
export const canGrantRole = (actor: RoleGiver, role: string): boolean =>
  can(actor, SYSTEM_PERMISSION) || actor.grants.includes(role);

/** لا يمنح أحد دوراً أعلى من صلاحيته أو نطاقاً أوسع من نطاقه */
export const canGrant = (
  actor: Place & RoleGiver,
  target: TargetPlace & { role: string },
): boolean => canGrantRole(actor, target.role) && scopeContains(actor, target);
