/**
 * السلفة: مال يأخذه التاجر قبل أن يصير جاهزاً، ويسدده من شحناته القادمة. بلا فائدة ولا رسم.
 * مغلقة حتى تحدد الإدارة حد الشركة، ثم تُفتح لكل تاجر وحده. هنا حساب السقف والتسديد بلا قاعدة ولا سيرفر.
 */
import { atLeast, atMost, type Condition, RECENT_DAYS } from "./early-pay.ts";
import type { WorkRules } from "./work-rules.ts";

export const ADVANCE_STATUSES = {
  requested: "تنتظر الإدارة",
  approved: "جاهزة للصرف",
  open: "يسددها",
  repaid: "سُددت",
  written_off: "شُطب باقيها",
  rejected: "مرفوضة",
  lapsed: "لم تُصرف في موعدها",
} as const;
export type AdvanceStatus = keyof typeof ADVANCE_STATUSES;
export const ADVANCE_STATUS_CODES = Object.keys(ADVANCE_STATUSES) as [
  AdvanceStatus,
  ...AdvanceStatus[],
];

export const ADVANCE_ACTIONS = {
  approve: "وافق",
  reject: "ارفض",
  pay: "سلّم السلفة",
  repay: "سدد نقداً",
  repay_ready: "سدد من ماله الجاهز",
  write_off: "اشطب الباقي",
} as const;
export type AdvanceAction = keyof typeof ADVANCE_ACTIONS;
export const ADVANCE_ACTION_CODES = Object.keys(ADVANCE_ACTIONS) as [
  AdvanceAction,
  ...AdvanceAction[],
];

/** لماذا صار يُخصم كل ما يصير جاهزاً، لا نسبة منه */
export const ADVANCE_FULL_REASONS = {
  late: "طالت مدتها",
  shrunk: "رجعت شحناته فنقص سقفه",
  merchant_stopped: "أُوقف حساب التاجر",
} as const;
export type AdvanceFullReason = keyof typeof ADVANCE_FULL_REASONS;
export const ADVANCE_FULL_REASON_CODES = Object.keys(ADVANCE_FULL_REASONS) as [
  AdvanceFullReason,
  ...AdvanceFullReason[],
];

const CEILING_STEP = 1000;
const REPAYMENT_STEP = 250;
const DAYS_IN_TRANSIT = 5;
/** شحنة أكبر من هذا العدد من متوسط شحناته تُحسب بقدره فقط */
export const BIGGEST_SHIPMENT = 3;

/** مبالغ شحناته الآن. ما دُفع أو حُجز أو صار جاهزاً أو عليه قضية ليس منها */
export interface AdvanceFacts {
  /** سُلّمت بإثبات كامل ولم يصل نقدها */
  proven: number;
  unproven: number;
  /** استلمناها ولم تُسلَّم، بحد ما يُسلَّم له في خمسة أيام */
  inTransit: number;
  /** أجور الشحنات المحسوبة كلها */
  fees: number;
  /** ما زادت به الخصومات على ماله الجاهز */
  owes: number;
  /** نسبة الراجع من المنتهية في آخر تسعين يوماً */
  returnRate: number;
}

/** من قيد التوصيل لا يُحسب أكثر مما يُسلَّم له في خمسة أيام */
export const mostInTransit = (deliveredLately: number): number =>
  Math.floor((deliveredLately / RECENT_DAYS) * DAYS_IN_TRANSIT);

/** الراجع الكثير يخفض نسبة قيد التوصيل نقطة بنقطة */
export const transitShare = (returnRate: number, rules: WorkRules): number =>
  Math.max(0, rules.advanceTransit - Math.max(0, returnRate - rules.advanceReturnRate));

/** قبل طرح ما بقي من سلفة مفتوحة. به يُقارن الباقي منها كل يوم */
export function advanceCeiling(facts: AdvanceFacts, rules: WorkRules): number {
  const inTransit = transitShare(facts.returnRate, rules);
  const sum =
    (facts.proven * rules.advanceDelivered +
      facts.unproven * rules.advanceTransit +
      facts.inTransit * inTransit) /
      100 -
    facts.fees -
    facts.owes;
  return Math.max(0, Math.floor(sum / CEILING_STEP) * CEILING_STEP);
}

export const ADVANCE_CONDITIONS = {
  daysWithUs: "مدة العمل معنا (يوم)",
  delivered: "شحنات سُلّمت في آخر 90 يوماً",
  openCases: "قضايا مفتوحة عند الإدارة",
} as const;
export type AdvanceCondition = keyof typeof ADVANCE_CONDITIONS;
export const ADVANCE_CONDITION_CODES = Object.keys(ADVANCE_CONDITIONS) as [
  AdvanceCondition,
  ...AdvanceCondition[],
];

export const advanceConditions = (
  facts: { daysWithUs: number; delivered: number; openCases: number },
  rules: WorkRules,
): Condition<AdvanceCondition>[] => [
  atLeast("daysWithUs", facts.daysWithUs, rules.advanceDaysWithUs),
  atLeast("delivered", facts.delivered, rules.advanceHistory),
  atMost("openCases", facts.openCases, 0),
];

/** نسبة التسديد لا تقل عن نسبة المسلّم في السقف، فتكفي الشحنات نفسها لتسديدها */
export const repaymentShare = (isFull: boolean, rules: WorkRules): number =>
  isFull ? 100 : Math.max(rules.advanceRepay, rules.advanceDelivered);

/**
 * نصيب السلفة من كل مبلغ صار جاهزاً، بترتيبها: ما عليه أولاً، ثم النسبة مما بقي،
 * ولا يتجاوز مجموعها الباقي من السلفة.
 */
export function splitRepayment(
  amounts: readonly number[],
  { owes, share, remaining }: { owes: number; share: number; remaining: number },
): number[] {
  let debt = owes;
  let left = remaining;
  return amounts.map((amount) => {
    const toDebt = Math.min(debt, amount);
    debt -= toDebt;
    const free = amount - toDebt;
    const part =
      share === 100 ? free : Math.floor((free * share) / 100 / REPAYMENT_STEP) * REPAYMENT_STEP;
    const taken = Math.min(left, part);
    left -= taken;
    return taken;
  });
}

/** رجعت شحناته فنقص سقفه عن الباقي بأكثر من الهامش. ما ينقص به السقف قليلاً كل يوم طبيعي */
export const advanceTooBig = (
  { remaining, amount }: { remaining: number; amount: number },
  ceiling: number,
  rules: WorkRules,
): boolean => remaining - ceiling > (amount * rules.advanceMargin) / 100;

export const advanceRemaining = ({
  amount,
  repaid,
  writtenOff,
}: {
  amount: number;
  repaid: number;
  writtenOff: number;
}): number => amount - repaid - writtenOff;
