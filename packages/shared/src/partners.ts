/** الشريك الاستراتيجي: منصة أو سوق فيه تجار كثيرون، يعمل نظامه باسم أي منهم بمفتاحه الواحد */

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
