/**
 * «عند التسليم»: تاجر موثوق يُدفع له قبل أن يصل نقد شحنته، ضمن سقف.
 * الاقتراح حساب ثابت يعرض سبب كل شرط، والقرار للإدارة.
 */
import type { WorkRules } from "./work-rules.ts";

export const EARLY_PAY_STATUSES = ["requested", "active", "rejected", "ended"] as const;
export type EarlyPayStatus = (typeof EARLY_PAY_STATUSES)[number];
export const EARLY_PAY_STATUS_LABELS: Record<EarlyPayStatus, string> = {
  requested: "ينتظر الإدارة",
  active: "يعمل",
  rejected: "مرفوض",
  ended: "انتهى",
};

/** ما يوقفه النظام بسببه فوراً، ثم تقرر الإدارة */
export const EARLY_PAY_PAUSES = {
  debt: "بقي عليه دين أكثر من المدة المسموحة",
  cancellations: "أُلغيت له تسليمات مدفوعة أكثر من المسموح",
  merchant_stopped: "أُوقف حساب التاجر",
  fraud: "قضية مفتوحة عند الإدارة",
} as const;
export type EarlyPayPause = keyof typeof EARLY_PAY_PAUSES;
export const EARLY_PAY_PAUSE_CODES = Object.keys(EARLY_PAY_PAUSES) as [
  EarlyPayPause,
  ...EarlyPayPause[],
];

/** يومان من مستحقات التاجر، والمتوسط من آخر ثلاثين يوماً */
const CEILING_DAYS = 2;
export const RECENT_DAYS = 30;
export const HISTORY_DAYS = 90;
const CEILING_STEP = 1000;

export interface EarlyPayFacts {
  daysWithUs: number;
  /** المسلّمة في آخر ثلاثين يوماً، وصافي حق التاجر منها */
  delivered: number;
  net: number;
  /** في آخر تسعين يوماً */
  finished: number;
  returned: number;
  /** أطول مدة بقي فيها عليه دين */
  longestDebtDays: number;
}

export const EARLY_PAY_CONDITIONS = {
  daysWithUs: "مدة العمل معنا (يوم)",
  delivered: "شحنات سُلّمت في آخر 30 يوماً",
  returnRate: "الراجع من المنتهية في آخر 90 يوماً (%)",
  debtDays: "أطول دين بقي عليه في آخر 90 يوماً (يوم)",
} as const;
export type EarlyPayCondition = keyof typeof EARLY_PAY_CONDITIONS;
export const EARLY_PAY_CONDITION_CODES = Object.keys(EARLY_PAY_CONDITIONS) as [
  EarlyPayCondition,
  ...EarlyPayCondition[],
];

export const EARLY_PAY_VERDICTS = ["suitable", "not_now", "not_enough"] as const;
export type EarlyPayVerdict = (typeof EARLY_PAY_VERDICTS)[number];
export const EARLY_PAY_VERDICT_LABELS: Record<EarlyPayVerdict, string> = {
  suitable: "مناسب",
  not_now: "غير مناسب الآن",
  not_enough: "البيانات لا تكفي",
};

/** شرط برقمه وحده، فيرى من يقرر لماذا لم يتحقق */
export interface Condition<Code extends string> {
  code: Code;
  value: number;
  limit: number;
  isMet: boolean;
}
export const atLeast = <Code extends string>(
  code: Code,
  value: number,
  limit: number,
): Condition<Code> => ({ code, value, limit, isMet: value >= limit });
export const atMost = <Code extends string>(
  code: Code,
  value: number,
  limit: number,
): Condition<Code> => ({ code, value, limit, isMet: value <= limit });

export const returnRateOf = ({
  finished,
  returned,
}: Pick<EarlyPayFacts, "finished" | "returned">): number =>
  finished === 0 ? 0 : Math.round((returned / finished) * 1000) / 10;

export interface EarlyPaySuggestion {
  verdict: EarlyPayVerdict;
  conditions: Condition<EarlyPayCondition>[];
  ceiling: number;
}

export function suggestEarlyPay(facts: EarlyPayFacts, rules: WorkRules): EarlyPaySuggestion {
  const conditions = [
    atLeast("daysWithUs", facts.daysWithUs, rules.earlyPayDays),
    atLeast("delivered", facts.delivered, rules.earlyPayDelivered),
    atMost("returnRate", returnRateOf(facts), rules.earlyPayReturnRate),
    atMost("debtDays", facts.longestDebtDays, rules.earlyPayDebtDays),
  ];
  const average = (Math.max(0, facts.net) / RECENT_DAYS) * CEILING_DAYS;
  const rounded = Math.floor(average / CEILING_STEP) * CEILING_STEP;
  return {
    verdict: verdictOf(facts, conditions),
    conditions,
    ceiling: Math.min(rounded, rules.earlyPayCeiling),
  };
}

function verdictOf(
  { finished }: EarlyPayFacts,
  conditions: EarlyPaySuggestion["conditions"],
): EarlyPayVerdict {
  if (finished === 0) return "not_enough";
  return conditions.every(({ isMet }) => isMet) ? "suitable" : "not_now";
}
