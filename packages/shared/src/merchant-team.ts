/**
 * فريق التاجر: عمل كل موظف عنده، وما يستطيعه، ومن يغيّره.
 * هذه الصلاحيات منفصلة عن صلاحيات الشركة في access.ts، ولا يتحول شيء من هنا إلى هناك.
 */

export const MEMBER_JOBS = [
  "owner",
  "store_manager",
  "order_entry",
  "packing",
  "customer_service",
  "accountant",
  "viewer",
] as const;
export type MemberJob = (typeof MEMBER_JOBS)[number];
/** ما يُختار عند الإضافة. الحساب له صاحب واحد، وتبديله نقل ملكية */
export const HIRED_JOBS = [
  "store_manager",
  "order_entry",
  "packing",
  "customer_service",
  "accountant",
  "viewer",
] as const satisfies readonly MemberJob[];
export type HiredJob = (typeof HIRED_JOBS)[number];

/** يفتحها صاحب الحساب أو يغلقها لموظف واحد */
export const OPTIONAL_POWERS = [
  "fee.read",
  "amount.approve",
  "claims.open",
  "exports.download",
  "money.use",
  "team.manage",
] as const;
export type OptionalPower = (typeof OPTIONAL_POWERS)[number];

const FIXED_POWERS = [
  /** المحاسب يرى الكشوف وأسطرها، لا زبائن المتاجر */
  "shipments.read",
  "shipments.create",
  "shipments.handover",
  "changes.request",
  "tickets.open",
  /** جهة الدفع، والأسعار، ومفتاح الربط، وقواعد المتجر، وصلاحيات الفريق */
  "account.own",
] as const;
export const MEMBER_POWERS = [...OPTIONAL_POWERS, ...FIXED_POWERS] as const;
export type MemberPower = (typeof MEMBER_POWERS)[number];

interface Job {
  label: string;
  can: string;
  cannot: string;
  fixed: readonly MemberPower[];
  /** المفتوح منها عند اختيار العمل */
  optional: readonly OptionalPower[];
}
const ALL_WORK = [
  "shipments.read",
  "shipments.create",
  "shipments.handover",
  "changes.request",
  "tickets.open",
] as const satisfies readonly MemberPower[];

export const JOBS: Record<MemberJob, Job> = {
  owner: {
    label: "صاحب الحساب",
    can: "كل شيء في الحساب",
    cannot: "",
    fixed: [...ALL_WORK, "account.own"],
    optional: OPTIONAL_POWERS,
  },
  store_manager: {
    label: "مدير متجر",
    can: "كل عمل الشحنات في متاجره، والموافقة على المبلغ ضمن حده، وإدارة موظفي متاجره",
    cannot: "رؤية الكشوف والرصيد، وطلب المال، وقبول التعويض",
    fixed: ALL_WORK,
    optional: ["fee.read", "amount.approve", "claims.open", "team.manage"],
  },
  order_entry: {
    label: "إدخال الطلبات",
    can: "إنشاء الشحنات، وتعديلها وإلغاؤها قبل الاستلام، والتتبع",
    cannot: "الموافقة على مبلغ، ورؤية الأجرة والكشوف",
    fixed: ["shipments.read", "shipments.create"],
    optional: [],
  },
  packing: {
    label: "تجهيز وتسليم",
    can: "طباعة الملصقات، وطلب الاستلام، وتأكيد العدد مع المندوب، واستلام الرواجع",
    cannot: "إنشاء شحنة أو تغييرها، ورؤية الكشوف",
    fixed: ["shipments.read", "shipments.handover"],
    optional: [],
  },
  customer_service: {
    label: "خدمة الزبائن",
    can: "التتبع، وطلب تغيير الموعد أو العنوان، والتذاكر",
    cannot: "تغيير المبلغ، ورؤية الأجرة والكشوف",
    fixed: ["shipments.read", "changes.request", "tickets.open"],
    optional: [],
  },
  accountant: {
    label: "محاسب",
    can: "يرى مال كل المتاجر ويطلبه، ويعترض على سطر في الكشف، ويجيب على مبلغ التعويض",
    cannot: "إنشاء شحنة، والموافقة على مبلغ، وتغيير جهة الدفع",
    fixed: [],
    optional: ["money.use", "fee.read", "exports.download"],
  },
  viewer: {
    label: "مطّلع",
    can: "رؤية شحنات متاجره",
    cannot: "أي تغيير",
    fixed: ["shipments.read"],
    optional: [],
  },
};

export const POWER_LABELS: Record<OptionalPower, string> = {
  "fee.read": "رؤية الأجرة",
  "amount.approve": "الموافقة على المبلغ والتسليم الجزئي",
  "claims.open": "فتح المطالبات",
  "exports.download": "تنزيل الملفات",
  "money.use": "المال: يرى مال كل المتاجر ويطلبه",
  "team.manage": "إدارة الفريق",
};

/** ما يعمله الموظف: عمله، وما فُتح له، وأين */
export interface Membership {
  job: MemberJob;
  /** المفتوح له الآن من الصلاحيات الاختيارية */
  powers: readonly OptionalPower[];
  /** المال للحساب كله، فمن يملكه يرى كل المتاجر */
  allStores: boolean;
  storeIds: readonly number[];
}

export const memberCan = (
  { job, powers }: Pick<Membership, "job" | "powers">,
  power: MemberPower,
): boolean => JOBS[job].fixed.includes(power) || (powers as readonly MemberPower[]).includes(power);

/** عمل لا يُربط بمتجر */
export const coversAccount = ({ job, powers }: Pick<Membership, "job" | "powers">): boolean =>
  job === "owner" || job === "accountant" || powers.includes("money.use");

/** حد التخفيض بالدينار. صاحب الحساب بلا حد */
export const DISCOUNT_PER_SHIPMENT = 10_000;
export const DISCOUNT_PER_DAY = 100_000;
export const MOST_MEMBERS = 20;
export const INVITE_HOURS = 48;
export const IDLE_DAYS = 60;
export const MEMBER_DEVICES = 2;

/** من له إدارة الفريق بلا ملكية يدير هذه الأعمال فقط */
const MANAGED_JOBS: readonly MemberJob[] = ["order_entry", "packing", "customer_service", "viewer"];

/** الأعمال التي تظهر في قائمة من يضيف */
export const jobsToGive = (actor: Membership): readonly HiredJob[] =>
  memberCan(actor, "account.own")
    ? HIRED_JOBS
    : memberCan(actor, "team.manage")
      ? HIRED_JOBS.filter((job) => MANAGED_JOBS.includes(job))
      : [];

/**
 * هل يضيف هذا الشخص الموظف أو يعدّله أو يوقفه؟ يُسأل عن حال الموظف قبل التغيير وبعده.
 * مدير متجر لا يمس من فُتحت له صلاحية اختيارية، ولا من له متجر خارج متاجره.
 */
export function mayManage(actor: Membership, target: Membership): boolean {
  if (target.job === "owner") return false;
  if (memberCan(actor, "account.own")) return true;
  return (
    memberCan(actor, "team.manage") &&
    MANAGED_JOBS.includes(target.job) &&
    target.powers.length === 0 &&
    !target.allStores &&
    (actor.allStores || target.storeIds.every((id) => actor.storeIds.includes(id)))
  );
}

interface Limits {
  discountPerShipment: number;
  discountPerDay: number;
}
/** صلاحيات لا يفتحها هاتف مفتوح وحده */
const GUARDED_POWERS: readonly OptionalPower[] = ["money.use", "team.manage"];

/** هل يحتاج التغيير إلى رمز جديد على هاتف صاحب الحساب؟ before غائب عند الإضافة */
export function needsFreshCode(
  before: (Pick<Membership, "powers"> & Limits) | null,
  after: Pick<Membership, "powers"> & Limits,
): boolean {
  const gained = GUARDED_POWERS.some(
    (power) => after.powers.includes(power) && !before?.powers.includes(power),
  );
  return (
    gained ||
    after.discountPerShipment > (before?.discountPerShipment ?? DISCOUNT_PER_SHIPMENT) ||
    after.discountPerDay > (before?.discountPerDay ?? DISCOUNT_PER_DAY)
  );
}
