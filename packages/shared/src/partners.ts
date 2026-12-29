/** الشريك الاستراتيجي: منصة أو سوق فيه تجار كثيرون، يعمل نظامه باسم أي منهم بمفتاحه الواحد */
import { formatMoney } from "./format.ts";

/** لمن يخرج مال التجار الذين فتح الشريك حساباتهم. من كان له حساب قبله يبقى ماله له دائماً */
export const PARTNER_PAY_WAYS = ["partner", "merchant"] as const;
export type PartnerPayWay = (typeof PARTNER_PAY_WAYS)[number];
export const PARTNER_PAY_LABELS: Record<PartnerPayWay, string> = {
  partner: "للشريك مجمعاً، وهو يدفع لتجاره",
  merchant: "لكل تاجر مباشرة",
};

/** ينضم من له حساب عندنا بموافقته وحدها، ويخرج متى شاء */
export const PARTNER_LINK_STATUSES = ["waiting", "active", "refused", "ended"] as const;
export type PartnerLinkStatus = (typeof PARTNER_LINK_STATUSES)[number];
export const PARTNER_LINK_LABELS: Record<PartnerLinkStatus, string> = {
  waiting: "ينتظر موافقة صاحبه",
  active: "يعمل",
  refused: "لم يوافق صاحبه",
  ended: "خرج منه",
};

export const PARTNER_LIMITS = {
  /** يتسع لمنصة فيها مئات المتاجر، ولا يبطئ غيرها */
  requestsPerMinute: 600,
  mostRequestsPerMinute: 3000,
  /** طلبات انضمام لم يُجب عنها. بعدها يعرف أنه يراسل من لا يعرفه */
  waiting: 100,
  /** بعد رفض أو خروج، لا يُسأل صاحب الحساب من جديد قبلها */
  askAgainDays: 7,
} as const;
/** الترويسة التي تقول باسم أي تاجر هذا الطلب */
export const MERCHANT_HEADER = "Dahab-Merchant";

/** نصيب الشريك من أجرة كل شحنة تُسلَّم لتجاره: مبلغ ثابت، أو نسبة من الأجرة */
export const COMMISSION_WAYS = ["per_delivery", "percent"] as const;
export type CommissionWay = (typeof COMMISSION_WAYS)[number];
export const COMMISSION_WAY_LABELS: Record<CommissionWay, string> = {
  per_delivery: "مبلغ عن كل شحنة تُسلَّم",
  percent: "نسبة من أجرة الشحنة",
};

/** يخرج من أجرتنا، فلا يزيد عليها. والكسر لنا */
export const partnerCommission = (way: CommissionWay, value: number, fee: number): number =>
  Math.min(fee, way === "percent" ? Math.floor((fee * value) / 100) : value);
export const commissionText = (way: CommissionWay, value: number): string =>
  way === "percent" ? `${value}% من أجرة كل شحنة` : `${formatMoney(value)} عن كل شحنة`;

/** اتفاق العمولة لا يُعدَّل بعد كتابته: الجديد ينهي السابق لحظة يبدأ */
export const COMMISSION_STATUSES = ["waiting", "agreed", "refused"] as const;
export const COMMISSION_STATE_LABELS = {
  waiting: "تنتظر الموافقة",
  upcoming: "تبدأ لاحقاً",
  active: "سارية",
  ended: "انتهت",
  refused: "مرفوضة",
} as const;
export type CommissionState = keyof typeof COMMISSION_STATE_LABELS;
export const COMMISSION_STATE_CODES = Object.keys(COMMISSION_STATE_LABELS) as [
  CommissionState,
  ...CommissionState[],
];
