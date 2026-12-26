/**
 * التعويض: كم ندفع، ومن يوافق. الشركة تدفع للتاجر أولاً ثم تبحث عمن أخطأ.
 * الأرقام هنا قيم أولية، والحدود من أرقام العمل.
 */

import type { Scope } from "./access.ts";
import type { Priced } from "./custody.ts";
import type { WorkRules } from "./work-rules.ts";

export const COMPENSATION_REASONS = {
  lost: "ضاعت أو تلفت كلها في الذهاب",
  lost_return: "ضاعت أو تلفت في الرجوع",
  partial: "تلف جزئي أو قطعة ناقصة",
  delay: "تأخير بسببنا",
  fee: "إعادة أجرة أُخذت خطأ",
} as const;
export type CompensationReason = keyof typeof COMPENSATION_REASONS;
export const COMPENSATION_REASON_CODES = Object.keys(COMPENSATION_REASONS) as [
  CompensationReason,
  ...CompensationReason[],
];

export const COMPENSATION_BASES = {
  collected: "ما كان التاجر سيستلمه",
  declared: "القيمة المعلنة",
  invoice: "فاتورة الشراء",
  market: "سعر السوق، متوسط ثلاثة أسعار",
  agreed: "مبلغ وافق عليه التاجر",
  fee: "الأجرة وحدها",
} as const;
export type CompensationBasis = keyof typeof COMPENSATION_BASES;
export const COMPENSATION_BASIS_CODES = Object.keys(COMPENSATION_BASES) as [
  CompensationBasis,
  ...CompensationBasis[],
];

export type Compensated = Priced & { fee: number | null };

/** ما كان التاجر سيستلمه عنها كلها. مبلغ القسم الذي اتُفق عليه لا يكفي إذا ضاعت قبل تسليمه */
export const merchantNet = ({ codAmount, wholeAmount, fee }: Compensated): number =>
  (wholeAmount ?? codAmount) - (fee ?? 0);

export interface Suggestion {
  reason: CompensationReason;
  basis: CompensationBasis;
  /** null إذا لا يعرفه النظام: يلزم فاتورة أو سعر سوق */
  amount: number | null;
}

/** في الذهاب ما كان سيستلمه التاجر. وفي الرجوع، أو بلا مبلغ، ما أعلنه من قيمتها */
export function suggestFor(s: Compensated, isReturning: boolean): Suggestion {
  const reason = isReturning ? "lost_return" : "lost";
  const net = merchantNet(s);
  if (!isReturning && net > 0) return { reason, basis: "collected", amount: net };
  if (s.declaredValue) return { reason, basis: "declared", amount: s.declaredValue };
  return { reason, basis: "invoice", amount: null };
}

/** من يوافق: أدنى نطاق يكفي، وكم شخصاً */
export interface Approval {
  scope: Scope;
  people: 1 | 2;
}

export interface Claim {
  amount: number;
  /** ما وافقنا عليه لهذا الفرع في هذا الشهر، بلا هذا */
  monthTotal: number;
  /** حادث واحد لعدة شحنات */
  isMass: boolean;
  /** المدير طرف فيها */
  involvesManager: boolean;
}

export function approvalFor(
  { amount, monthTotal, isMass, involvesManager }: Claim,
  rules: Pick<WorkRules, "compensationBranch" | "compensationRegion" | "compensationMonth">,
): Approval {
  if (isMass || amount > rules.compensationRegion) return { scope: "company", people: 2 };
  if (involvesManager || monthTotal + amount > rules.compensationMonth) {
    return { scope: "company", people: 1 };
  }
  return { scope: amount > rules.compensationBranch ? "region" : "branch", people: 1 };
}

/** يعترض التاجر مرتين، وبعدهما تسوية مكتوبة أو القضاء */
export const OBJECTION_ROUNDS = 2;
export const OBJECTION_DAYS = 30;
/** أيام اختيار التاجر إذا وُجدت شحنته بعد أن عُوّض عنها. إذا لم يرد احتفظ بالمبلغ */
export const FOUND_ANSWER_DAYS = 3;
export const isTotalLoss = (reason: CompensationReason): boolean =>
  reason === "lost" || reason === "lost_return";

/** الأجرة تُعاد وحدها، فأساسها هي */
export const isFeeReason = (reason: CompensationReason): boolean =>
  reason === "delay" || reason === "fee";

const RANK: Record<Scope, number> = { branch: 0, region: 1, company: 2 };
export const reaches = (scope: Scope, needed: Scope): boolean => RANK[scope] >= RANK[needed];
export const higher = (a: Scope, b: Scope): Scope => (reaches(a, b) ? a : b);
