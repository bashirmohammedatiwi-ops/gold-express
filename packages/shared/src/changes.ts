/**
 * تغيير يطلبه التاجر أو الزبون في شحنة لم تُسلَّم: ما يُنفذ فوراً، وما يقرره موظف المتابعة،
 * وما يفعله من بيده الشحنة حتى لا يعمل على القيمة القديمة. القواعد هنا، ويقرؤها النموذج والخادم معاً.
 */
import { type Membership, memberCan } from "./merchant-team.ts";
import type { Direction, HolderType, Status } from "./shipment.ts";
import { FINAL_STATUSES } from "./shipment.ts";

export const CHANGES = {
  date: "موعد التوصيل",
  address: "العنوان",
  phone: "رقم الزبون",
  phone2: "رقم ثانٍ للزبون",
  note: "ملاحظة للمندوب",
  cancel: "إلغاء الشحنة",
  amount: "المبلغ",
} as const;
export type ChangeKind = keyof typeof CHANGES;
export const CHANGE_KINDS = Object.keys(CHANGES) as [ChangeKind, ...ChangeKind[]];
/** ما يُطلب بهذه القواعد. للمبلغ موافقته في amounts.ts، ويؤكده بعدها من بيده الشحنة كغيره */
export type AskedKind = Exclude<ChangeKind, "amount">;
export const ASKED_KINDS = CHANGE_KINDS.filter((kind) => kind !== "amount");

export const CHANGE_STATUSES = {
  asked: "ينتظر قرار المتابعة",
  waiting: "ينتظر التأكيد",
  stuck: "تعذر، وينتظر جواباً",
  seen: "مؤكد",
  kept_old: "بقيت القيمة القديمة",
  replaced: "استُبدل بتغيير أحدث",
  dropped: "انتهت الشحنة قبله",
  done: "نُفذ",
  refused: "لم تقبله المتابعة",
  withdrawn: "ألغاه من طلبه",
} as const;
export type ChangeStatus = keyof typeof CHANGE_STATUSES;
export const CHANGE_STATUS_CODES = Object.keys(CHANGE_STATUSES) as [
  ChangeStatus,
  ...ChangeStatus[],
];
/** لم ينتهِ بعد، وقد يوقف الشحنة */
export const OPEN_CHANGES = [
  "asked",
  "waiting",
  "stuck",
] as const satisfies readonly ChangeStatus[];

/** أين الشحنة، فمن يؤكد */
export const CHANGE_PLACES = {
  merchant: "قبل الاستلام من التاجر",
  store: "في المخزن",
  courier: "مع المندوب",
  road: "في الطريق بين فرعين",
} as const;
export type ChangePlace = keyof typeof CHANGE_PLACES;
export const CHANGE_PLACE_CODES = Object.keys(CHANGE_PLACES) as [ChangePlace, ...ChangePlace[]];

export function changePlace(s: { status: Status; holderType: HolderType }): ChangePlace {
  if (s.status === "in_transit") return "road";
  if (s.holderType === "courier") return "courier";
  return s.holderType === "merchant" ? "merchant" : "store";
}

interface Trouble {
  label: string;
  places: readonly ChangePlace[];
  /** يكمل على القيمة القديمة، أو تنتظر الشحنة جواباً، أو تُفتح قضيتها، أو نبحث عنها */
  next: "keep_old" | "ask" | "case" | "search";
}
/** لماذا تعذر */
export const CHANGE_TROUBLES = {
  at_customer: { label: "أنا عند الزبون الآن", places: ["courier"], next: "keep_old" },
  off_route: { label: "خارج طريقي اليوم", places: ["courier"], next: "ask" },
  incomplete: { label: "العنوان ناقص", places: ["courier"], next: "ask" },
  not_with_me: { label: "الشحنة ليست معي", places: ["courier"], next: "search" },
  damaged: { label: "وجدتها تالفة", places: ["store"], next: "case" },
  holiday: { label: "الموعد الجديد عطلة", places: ["store"], next: "ask" },
  unclear: { label: "تحتاج سؤال التاجر", places: ["store", "merchant"], next: "ask" },
} as const satisfies Record<string, Trouble>;
export type ChangeTrouble = keyof typeof CHANGE_TROUBLES;
export const CHANGE_TROUBLE_CODES = Object.keys(CHANGE_TROUBLES) as [
  ChangeTrouble,
  ...ChangeTrouble[],
];
export const changeTrouble = (code: ChangeTrouble): Trouble => CHANGE_TROUBLES[code];
export const troublesAt = (place: ChangePlace): ChangeTrouble[] =>
  CHANGE_TROUBLE_CODES.filter((code) => changeTrouble(code).places.includes(place));

/** مهلة من بيده الشحنة، بدقائق الدوام. الطريق بلا مهلة، ويبدأ عدّها عند الوصول */
export const COURIER_ANSWER_MINUTES = 10;
/** يذكّره هاتفه إذا بقي من مهلته هذا */
export const COURIER_REMINDER_MINUTES = 5;
export const STORE_ANSWER_MINUTES = 60;

/** فوقها لا يتغير العنوان أو الهاتف بكلمة في مكالمة */
export const CHANGE_CHECK_VALUE = 1_000_000;
/** التغيير الثالث في اليوم نفسه يقرره موظف */
export const FREE_CHANGES_A_DAY = 2;

/** ما تُبنى عليه القاعدة من حال الشحنة الآن */
export interface ChangeFacts {
  /** أثبت صاحب الحساب أنه هو، برمز وصل هاتفه */
  isOwnerConfirmed: boolean;
  status: Status;
  direction: Direction;
  returnDecided: boolean;
  hasOpenCase: boolean;
  /** العنوان المطلوب يذكر منطقة أخرى، وللأخرى فرعها وأجرتها */
  isElsewhere: boolean;
  /** خرجت مع مندوب ولو مرة */
  wentOut: boolean;
  codAmount: number;
  /** الأكبر من مبلغها وقيمتها المعلنة */
  value: number;
  /** آخر موعد يُقبل. null إذا انتهت أيام التأجيل */
  dateUntil: string | null;
  /** الموعد الحالي قاله الزبون بنفسه */
  isCustomersDate: boolean;
  visitsOver: boolean;
  changesToday: number;
}

/** لماذا لا يُنفذ فوراً: لموظف المتابعة ما يفعله، وللتاجر ما سيحدث */
const REASONS = {
  over: { staff: "انتهت هذه الشحنة", merchant: "انتهت هذه الشحنة" },
  returning: {
    staff: "راجعها مؤكد، فلا يتغير شيء فيها",
    merchant: "هي راجعة إليك، فلا يتغير شيء فيها",
  },
  has_case: {
    staff: "عليها قضية مفتوحة. تُحسم القضية أولاً",
    merchant: "نحقق في مشكلة عليها. لا يتغير شيء حتى ننتهي",
  },
  many_today: {
    staff: "تغيرت مرتين اليوم. تأكد من التاجر قبل الثالثة",
    merchant: "تغيرت مرتين اليوم، فيراجع هذا التغيير موظف",
  },
  no_days: {
    staff: "انتهت أيام تأجيلها. تُسلَّم أو تعود",
    merchant: "انتهت أيام تأجيلها. تُسلَّم أو تعود",
  },
  customers_date: {
    staff: "الزبون حدد موعدها بنفسه. أخبره قبل تغييره",
    merchant: "الزبون حدد هذا الموعد بنفسه، فنخبره قبل تغييره",
  },
  extra_visit: {
    staff: "انتهت زياراتها، وهذه زيارة إضافية",
    merchant: "انتهت زياراتها، فيقرر الزيارة الإضافية موظف",
  },
  unknown_caller: {
    staff: "مدفوعة مسبقاً أو غالية. اتصل بالرقم المثبت في حساب التاجر، لا برقم من طلب",
    merchant: "لحمايتك، يحتاج هذا التغيير رمزاً يصل هاتف صاحب الحساب",
  },
  elsewhere: {
    staff: "العنوان يذكر منطقة أخرى. عدّل المنطقة من بيانات الشحنة، فقد تتغير الأجرة",
    merchant: "العنوان الجديد يذكر منطقة أخرى، فيتأكد موظف من المنطقة والأجرة",
  },
  went_out: {
    staff: "خرجت بالرقم القديم. تأكد أن الرقم الجديد للزبون نفسه",
    merchant: "خرجت بالرقم القديم، فيتأكد موظف من الرقم الجديد",
  },
  on_road: {
    staff: "هي في الطريق الآن. تُلغى بعد دخولها المخزن",
    merchant: "هي في الطريق الآن. تستطيع إيقافها بعد وصولها المخزن",
  },
  has_return: {
    staff: "استلمناها، فتعود إلى التاجر راجعة وعليها أجرة الراجع",
    merchant: "استلمناها منك، فترجع إليك وقد تُحسب أجرة الراجع",
  },
} as const;
type Reason = keyof typeof REASONS;

type Ruling = { allow: "direct"; because: null } | { allow: "decision" | "no"; because: Reason };
const DIRECT: Ruling = { allow: "direct", because: null };
const decision = (because: Reason): Ruling => ({ allow: "decision", because });
const no = (because: Reason): Ruling => ({ allow: "no", because });

/** لا يتغير فيها شيء الآن، مهما كان المطلوب */
function stopOf(s: Pick<ChangeFacts, "status" | "direction" | "returnDecided" | "hasOpenCase">) {
  if (FINAL_STATUSES.includes(s.status)) return "over";
  if (s.direction === "return" || s.returnDecided) return "returning";
  return s.hasOpenCase ? "has_case" : null;
}
export function changeStopped(
  facts: Parameters<typeof stopOf>[0],
): (typeof REASONS)[Reason] | null {
  const stop = stopOf(facts);
  return stop && REASONS[stop];
}

function rulingOn(kind: AskedKind, s: ChangeFacts): Ruling {
  const stop = stopOf(s);
  if (stop) return no(stop);
  const own = ruleOf(kind, s);
  if (own.allow === "direct" && s.changesToday >= FREE_CHANGES_A_DAY) return decision("many_today");
  return own;
}

function ruleOf(kind: AskedKind, s: ChangeFacts): Ruling {
  switch (kind) {
    case "date":
      if (s.dateUntil === null) return no("no_days");
      if (s.isCustomersDate) return decision("customers_date");
      return s.visitsOver ? decision("extra_visit") : DIRECT;
    case "address":
      if (!isKnownCaller(s)) return decision("unknown_caller");
      return s.isElsewhere ? decision("elsewhere") : DIRECT;
    case "phone2":
      return isKnownCaller(s) ? DIRECT : decision("unknown_caller");
    case "phone":
      if (!isKnownCaller(s)) return decision("unknown_caller");
      return s.wentOut ? decision("went_out") : DIRECT;
    case "note":
      return DIRECT;
    case "cancel":
      if (s.status === "new") return DIRECT;
      return s.status === "picked_up" || s.status === "in_transit"
        ? no("on_road")
        : decision("has_return");
  }
}

const isKnownCaller = ({ isOwnerConfirmed, codAmount, value }: ChangeFacts): boolean =>
  isOwnerConfirmed || (codAmount > 0 && value <= CHANGE_CHECK_VALUE);

/** direct يُنفذ فوراً، وdecision يحتاج موظفاً يكتب سببه، وno لا يُنفذ من هنا */
export type ChangeVerdict =
  { allow: "direct"; why: null } | { allow: "decision" | "no"; why: string };
export function changeVerdict(kind: AskedKind, facts: ChangeFacts): ChangeVerdict {
  const { allow, because } = rulingOn(kind, facts);
  return allow === "direct" ? { allow, why: null } : { allow, why: REASONS[because].staff };
}

/** طريق التغيير لمن يطلبه من تطبيق التاجر: الآن، أو برمز صاحب الحساب، أو بقرار موظف */
export const CHANGE_WAYS = ["now", "owner_code", "staff", "no"] as const;
export type ChangeWay =
  { way: "now"; why: null } | { way: Exclude<(typeof CHANGE_WAYS)[number], "now">; why: string };
export function changeWay(kind: AskedKind, facts: ChangeFacts): ChangeWay {
  const asIs = rulingOn(kind, facts);
  if (asIs.allow === "direct") return { way: "now", why: null };
  const withCode = rulingOn(kind, { ...facts, isOwnerConfirmed: true });
  if (withCode.allow === "direct")
    return { way: "owner_code", why: REASONS[asIs.because].merchant };
  const { allow, because } = withCode;
  return { way: allow === "no" ? "no" : "staff", why: REASONS[because].merchant };
}

/** ما يطلبه كل عمل عند التاجر. الرقم والإيقاف لمن ينشئ الشحنات ويتابعها معاً */
const FOR_ANY_ASKER: readonly AskedKind[] = ["date", "address", "note"];
export const mayAskChange = (
  member: Pick<Membership, "job" | "powers">,
  kind: AskedKind,
): boolean =>
  memberCan(member, "changes.request") &&
  (FOR_ANY_ASKER.includes(kind) || memberCan(member, "shipments.create"));
