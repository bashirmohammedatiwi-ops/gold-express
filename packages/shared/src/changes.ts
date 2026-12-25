/**
 * تغيير يطلبه التاجر أو الزبون في شحنة لم تُسلَّم: ما يُنفذ فوراً، وما يقرره موظف المتابعة،
 * وما يفعله من بيده الشحنة حتى لا يعمل على القيمة القديمة. القواعد هنا، ويقرؤها النموذج والخادم معاً.
 */
import type { Direction, HolderType, Status } from "./shipment.ts";
import { FINAL_STATUSES } from "./shipment.ts";

export const CHANGES = {
  date: "موعد التوصيل",
  address: "العنوان",
  phone: "رقم الزبون",
  phone2: "رقم ثانٍ للزبون",
  note: "ملاحظة للمندوب",
  cancel: "إلغاء الشحنة",
} as const;
export type ChangeKind = keyof typeof CHANGES;
export const CHANGE_KINDS = Object.keys(CHANGES) as [ChangeKind, ...ChangeKind[]];

export const CHANGE_STATUSES = {
  waiting: "ينتظر التأكيد",
  stuck: "تعذر، وينتظر جواباً",
  seen: "مؤكد",
  kept_old: "بقيت القيمة القديمة",
  replaced: "استُبدل بتغيير أحدث",
  dropped: "انتهت الشحنة قبله",
  done: "نُفذ",
} as const;
export type ChangeStatus = keyof typeof CHANGE_STATUSES;
export const CHANGE_STATUS_CODES = Object.keys(CHANGE_STATUSES) as [
  ChangeStatus,
  ...ChangeStatus[],
];
/** لم ينتهِ بعد، وقد يوقف الشحنة */
export const OPEN_CHANGES = ["waiting", "stuck"] as const satisfies readonly ChangeStatus[];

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
  /** يكمل على القيمة القديمة، أو تنتظر الشحنة جواباً، أو تُفتح قضيتها */
  next: "keep_old" | "ask" | "case";
}
/** لماذا تعذر */
export const CHANGE_TROUBLES = {
  at_customer: { label: "أنا عند الزبون الآن", places: ["courier"], next: "keep_old" },
  off_route: { label: "خارج طريقي اليوم", places: ["courier"], next: "ask" },
  incomplete: { label: "العنوان ناقص", places: ["courier"], next: "ask" },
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
export const STORE_ANSWER_MINUTES = 60;

/** فوقها لا يتغير العنوان أو الهاتف بكلمة في مكالمة */
export const CHANGE_CHECK_VALUE = 1_000_000;
/** التغيير الثالث في اليوم نفسه يقرره موظف */
export const FREE_CHANGES_A_DAY = 2;

/** ما تُبنى عليه القاعدة من حال الشحنة الآن */
export interface ChangeFacts {
  status: Status;
  direction: Direction;
  returnDecided: boolean;
  hasOpenCase: boolean;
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

/** direct يُنفذ فوراً، وdecision يحتاج موظفاً يكتب سببه، وno لا يُنفذ من هنا */
export type ChangeVerdict =
  { allow: "direct"; why: null } | { allow: "decision" | "no"; why: string };
const DIRECT: ChangeVerdict = { allow: "direct", why: null };
const decision = (why: string): ChangeVerdict => ({ allow: "decision", why });
const no = (why: string): ChangeVerdict => ({ allow: "no", why });

export function changeVerdict(kind: ChangeKind, s: ChangeFacts): ChangeVerdict {
  if (FINAL_STATUSES.includes(s.status)) return no("انتهت هذه الشحنة");
  if (s.direction === "return" || s.returnDecided) return no("راجعها مؤكد، فلا يتغير شيء فيها");
  if (s.hasOpenCase) return no("عليها قضية مفتوحة. تُحسم القضية أولاً");
  const own = ruleOf(kind, s);
  if (own.allow === "direct" && s.changesToday >= FREE_CHANGES_A_DAY) {
    return decision("تغيرت مرتين اليوم. تأكد من التاجر قبل الثالثة");
  }
  return own;
}

function ruleOf(kind: ChangeKind, s: ChangeFacts): ChangeVerdict {
  switch (kind) {
    case "date":
      if (s.dateUntil === null) return no("انتهت أيام تأجيلها. تُسلَّم أو تعود");
      if (s.isCustomersDate) return decision("الزبون حدد موعدها بنفسه. أخبره قبل تغييره");
      return s.visitsOver ? decision("انتهت زياراتها، وهذه زيارة إضافية") : DIRECT;
    case "address":
    case "phone2":
      return needsKnownCaller(s) ?? DIRECT;
    case "phone":
      return (
        needsKnownCaller(s) ??
        (s.wentOut ? decision("خرجت بالرقم القديم. تأكد أن الرقم الجديد للزبون نفسه") : DIRECT)
      );
    case "note":
      return DIRECT;
    case "cancel":
      if (s.status === "new") return DIRECT;
      if (s.status === "picked_up" || s.status === "in_transit") {
        return no("هي في الطريق الآن. تُلغى بعد دخولها المخزن");
      }
      return decision("استلمناها، فتعود إلى التاجر راجعة وعليها أجرة الراجع");
  }
}

const needsKnownCaller = ({ codAmount, value }: ChangeFacts): ChangeVerdict | null =>
  codAmount === 0 || value > CHANGE_CHECK_VALUE
    ? decision("مدفوعة مسبقاً أو غالية. اتصل بالرقم المثبت في حساب التاجر، لا برقم من طلب")
    : null;
