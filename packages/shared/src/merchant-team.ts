/**
 * فريق التاجر: عمل كل موظف عنده، وما يستطيعه، ومن يغيّره.
 * هذه الصلاحيات منفصلة عن صلاحيات الشركة في access.ts، ولا يتحول شيء من هنا إلى هناك.
 */
import type { Governorate } from "./governorates.ts";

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
  /** عمله، وما لا يفعله صاحب هذا العمل مهما فُتح له */
  work: readonly string[];
  never: readonly string[];
  /** صلاحيات يُقال له إنها ليست عنده ما دامت مغلقة. الباقي يُذكر إذا فُتح فقط */
  saidWhenClosed: readonly OptionalPower[];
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
    work: ["كل شيء في الحساب"],
    never: [],
    saidWhenClosed: [],
    fixed: [...ALL_WORK, "account.own"],
    optional: OPTIONAL_POWERS,
  },
  store_manager: {
    label: "مدير متجر",
    work: ["كل عمل الشحنات في متاجره"],
    never: [],
    saidWhenClosed: ["fee.read", "amount.approve", "team.manage", "money.use"],
    fixed: ALL_WORK,
    optional: ["fee.read", "amount.approve", "claims.open", "team.manage"],
  },
  order_entry: {
    label: "إدخال الطلبات",
    work: ["إنشاء الشحنات", "تعديلها وإلغاؤها قبل الاستلام", "التتبع"],
    never: [],
    saidWhenClosed: ["amount.approve", "fee.read", "money.use"],
    fixed: ["shipments.read", "shipments.create"],
    optional: [],
  },
  packing: {
    label: "تجهيز وتسليم",
    work: ["طباعة الملصقات", "طلب الاستلام", "تأكيد العدد مع المندوب", "استلام الرواجع"],
    never: ["إنشاء شحنة أو تغييرها"],
    saidWhenClosed: ["money.use"],
    fixed: ["shipments.read", "shipments.handover"],
    optional: [],
  },
  customer_service: {
    label: "خدمة الزبائن",
    work: ["التتبع", "طلب تغيير الموعد أو العنوان", "التذاكر"],
    never: [],
    saidWhenClosed: ["amount.approve", "fee.read", "money.use"],
    fixed: ["shipments.read", "changes.request", "tickets.open"],
    optional: [],
  },
  accountant: {
    label: "محاسب",
    work: ["الاعتراض على سطر في الكشف"],
    never: ["إنشاء شحنة", "تغيير جهة الدفع"],
    saidWhenClosed: ["amount.approve"],
    fixed: [],
    optional: ["money.use", "fee.read", "exports.download"],
  },
  viewer: {
    label: "مطّلع",
    work: ["رؤية شحنات متاجره"],
    never: ["أي تغيير"],
    saidWhenClosed: ["money.use"],
    fixed: ["shipments.read"],
    optional: [],
  },
};

/** الصلاحية المفتوحة في جملة «يستطيع»، والمغلقة في جملة «لا يستطيع» */
const POWER_SENTENCES: Record<OptionalPower, string> = {
  "money.use": "رؤية رصيد كل المتاجر وكشوفها، وطلب المال، وجواب التعويض",
  "fee.read": "رؤية الأجرة",
  "amount.approve": "الموافقة على تخفيض المبلغ ضمن حده",
  "claims.open": "فتح المطالبات",
  "exports.download": "تنزيل الملفات",
  "team.manage": "إدارة موظفي متاجره",
};
const inOrder = Object.keys(POWER_SENTENCES) as OptionalPower[];

/** جملتان عما يستطيعه الموظف فعلاً: عمله، وما فُتح له أو أُغلق عنه */
export function workSentences({ job, powers }: Pick<Membership, "job" | "powers">): {
  canText: string;
  cannotText: string;
} {
  const { work, never, saidWhenClosed } = JOBS[job];
  if (job === "owner") return { canText: work.join(""), cannotText: "" };
  const say = (list: readonly OptionalPower[]) => list.map((power) => POWER_SENTENCES[power]);
  return {
    canText: [...work, ...say(inOrder.filter((power) => powers.includes(power)))].join("، و"),
    cannotText: [...never, ...say(saidWhenClosed.filter((power) => !powers.includes(power)))].join(
      "، و",
    ),
  };
}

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
  /** قيد يضعه صاحب الحساب وحده: يرى شحناته هو، لا شحنات زملائه */
  onlyOwn: boolean;
  /** قيد مثله: زبائن هذه المحافظات وحدها. فارغة يعني كلها */
  governorates: readonly Governorate[];
}

/** يرى قسماً من شحنات متاجره، فلا يعدّ طروداً ولا يستلمها: في العدد ما لا يراه */
export const seesPart = ({
  onlyOwn,
  governorates,
}: Pick<Membership, "onlyOwn" | "governorates">): boolean => onlyOwn || governorates.length > 0;

/** ما يبقى لصاحب الحساب وفريقه حتى توافق الإدارة العامة على تفعيله */
const HELD_OWNER: readonly MemberPower[] = ["shipments.read", "shipments.create"];
const HELD_FROM_TEAM: readonly MemberPower[] = ["money.use", "team.manage"];

const closedWhileHeld = (job: MemberJob, power: MemberPower): boolean =>
  job === "owner" ? !HELD_OWNER.includes(power) : HELD_FROM_TEAM.includes(power);

export const heldPowers = (job: MemberJob): MemberPower[] =>
  MEMBER_POWERS.filter((power) => closedWhileHeld(job, power));

export function memberCan(
  { job, powers, isHeld = false }: Pick<Membership, "job" | "powers"> & { isHeld?: boolean },
  power: MemberPower,
): boolean {
  if (isHeld && closedWhileHeld(job, power)) return false;
  return JOBS[job].fixed.includes(power) || (powers as readonly MemberPower[]).includes(power);
}

/** عمل لا يُربط بمتجر */
export const coversAccount = ({ job, powers }: Pick<Membership, "job" | "powers">): boolean =>
  job === "owner" || job === "accountant" || powers.includes("money.use");

/** حد التخفيض بالدينار. صاحب الحساب بلا حد */
export const DISCOUNT_PER_SHIPMENT = 10_000;
export const DISCOUNT_PER_DAY = 100_000;
export const MOST_MEMBERS = 20;
export const INVITE_HOURS = 48;
/** شحنة كُتبت بلا إنترنت: بعدها طلب الزبون لم يعد طلباً، ولا يبقى باب مفتوح لمن خرج من عمله */
export const LATE_DAYS = 30;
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
 * مدير متجر لا يمس من فُتحت له صلاحية اختيارية أو قُيّد بقسم، ولا من له متجر خارج متاجره.
 * والمقيّد نفسه لا يضيف أحداً، فقد يرى من يضيفه ما لا يراه هو.
 */
export function mayManage(actor: Membership, target: Membership): boolean {
  if (target.job === "owner") return false;
  if (memberCan(actor, "account.own")) return true;
  return (
    memberCan(actor, "team.manage") &&
    MANAGED_JOBS.includes(target.job) &&
    target.powers.length === 0 &&
    !seesPart(target) &&
    !seesPart(actor) &&
    !target.allStores &&
    (actor.allStores || target.storeIds.every((id) => actor.storeIds.includes(id)))
  );
}

interface Limits {
  discountPerShipment: number;
  discountPerDay: number;
}
/** صلاحيات على الحساب كله: لا يفتحها هاتف مفتوح وحده، ولا تُعطى لمن يعمل في محافظات بعينها */
export const GUARDED_POWERS: readonly OptionalPower[] = ["money.use", "team.manage"];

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
