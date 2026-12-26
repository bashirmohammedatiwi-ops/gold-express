/**
 * تغيير مبلغ الشحنة بعد أن استلمناها. لا ينقص بكلمة موظف عندنا: يوافق عليه التاجر من تطبيقه،
 * أو برمز يصل هاتفه، أو بقاعدة كتبها قبل ذلك. القواعد هنا، ويقرؤها الخادم والشاشات معاً.
 */

/** لماذا لا يدفع الزبون المبلغ المكتوب */
export const AMOUNT_REASONS = {
  agreed_less: "السعر المتفق أقل",
  cannot_pay: "لا يملك المبلغ",
  refuses_fee: "رفض الأجرة",
} as const;
export type AmountReason = keyof typeof AMOUNT_REASONS;
export const AMOUNT_REASON_CODES = Object.keys(AMOUNT_REASONS) as [AmountReason, ...AmountReason[]];

/** ما يطلبه الزبون: السعر وحده، أو يأخذ قسماً، أو يبدّلها. الأخيران يرجع معهما شيء إلى التاجر */
export const AMOUNT_KINDS = {
  amount: "دفع مبلغاً آخر",
  partial: "أخذ قسماً منها",
  swap: "تبديل",
} as const;
export type AmountKind = keyof typeof AMOUNT_KINDS;
export const AMOUNT_KIND_CODES = Object.keys(AMOUNT_KINDS) as [AmountKind, ...AmountKind[]];

/** ما يستلمه المندوب من الزبون عند التسليم، ويرجع شحنة مرتبطة بها حتى تصل التاجر */
export interface ComesBack {
  kind: Exclude<AmountKind, "amount">;
  pieces: number;
  what: string;
}
export const backText = ({ pieces, what }: ComesBack): string =>
  `${pieces === 1 ? "قطعة واحدة" : pieces === 2 ? "قطعتان" : `${pieces} ${pieces > 10 ? "قطعة" : "قطع"}`}: ${what}`;

export const AMOUNT_STATUSES = {
  waiting: "ينتظر رد التاجر",
  approved: "وافق التاجر",
  refused: "رفض التاجر",
  expired: "لم يرد التاجر",
  replaced: "طُلب مبلغ آخر بعده",
  dropped: "انتهت الشحنة قبله",
} as const;
export type AmountStatus = keyof typeof AMOUNT_STATUSES;
export const AMOUNT_STATUS_CODES = Object.keys(AMOUNT_STATUSES) as [
  AmountStatus,
  ...AmountStatus[],
];

/** كيف وافق */
export const AMOUNT_WAYS = {
  app: "من تطبيقه",
  code: "برمز وصل هاتفه",
  rule: "بموافقة سابقة منه",
} as const;
export type AmountWay = keyof typeof AMOUNT_WAYS;
export const AMOUNT_WAY_CODES = Object.keys(AMOUNT_WAYS) as [AmountWay, ...AmountWay[]];

/** ما يُقرأ للمندوب بالهاتف وهو بلا إنترنت. وما يُحسب منه، ويحسبه هاتفه بالطريقة نفسها */
export const APPROVAL_CODE_DIGITS = 6;
export const approvalText = (
  number: string,
  { kind, after, backPieces }: { kind: AmountKind; after: number; backPieces: number | null },
): string => [number, kind, after, backPieces ?? 0].join(":");

/** بعدها يصل الطلب صاحب الحساب أيضاً، وبعد الثانية تنتهي المهلة كلها ولا يتغير شيء */
export const OWNER_JOINS_MINUTES = 5;
export const AMOUNT_ANSWER_MINUTES = 15;
/** ما نطلبه نحن من التاجر في الشحنة الواحدة */
export const MOST_AMOUNT_ASKS = 5;

/** أقل نسبة يقبلها التاجر بلا سؤال، من مبلغ الشحنة الأول */
export const LEAST_PERCENT = 50;
export const MOST_PERCENT = 99;

interface CutLimits {
  discountPerShipment: number;
  discountPerDay: number;
}
/** ما خُفّض قبل هذه المرة: على الشحنة من الجميع، واليوم من هذا الموظف على كل شحناته */
export interface CutsBefore {
  onShipment: number;
  today: number;
}
/** أي حد يتجاوزه هذا التخفيض، أو null */
export function limitPassed(
  limits: CutLimits,
  before: CutsBefore,
  cut: number,
): "shipment" | "day" | null {
  if (cut <= 0) return null;
  if (before.onShipment + cut > limits.discountPerShipment) return "shipment";
  return before.today + cut > limits.discountPerDay ? "day" : null;
}

/** يوافق النظام عن التاجر إذا لم ينزل المبلغ عن نسبته. original مبلغها قبل كل تخفيض */
export const passesRule = (minPercent: number | null, original: number, after: number): boolean =>
  minPercent !== null && after * 100 >= original * minPercent;
