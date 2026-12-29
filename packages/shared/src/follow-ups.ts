/**
 * المتابعة: مهمة واحدة مفتوحة لكل شحنة تعثرت، وترتيبها بين المهام، وما يحدث بعد كل اتصال.
 * الاتصال مكالمة من موظف، والزيارة ذهاب المندوب. لكل منهما عدّاد.
 */
import { type Priced, shipmentValue } from "./custody.ts";
import type { FailureReason } from "./shipment.ts";
import type { WorkRules } from "./work-rules.ts";

export const FOLLOW_UPS = {
  courier_waiting: "المندوب ينتظر عند الزبون",
  high_value: "شحنة عالية القيمة",
  no_answer: "الزبون لا يرد",
  confirm_return: "راجع ينتظر التأكيد",
  wrong_number: "رقم الزبون خطأ",
  address: "مشكلة في العنوان",
  refused: "رفض الطلب",
  kept_long: "باقية مع المندوب منذ أيام",
  asked: "طلبها الدعم",
  carrier_partial: "الشركة سلّمت قسماً منها",
} as const;
export type FollowUpKind = keyof typeof FOLLOW_UPS;
export const FOLLOW_UP_KINDS = Object.keys(FOLLOW_UPS) as [FollowUpKind, ...FollowUpKind[]];

/** بمن نتصل الآن */
export const CALL_PARTIES = { customer: "الزبون", merchant: "التاجر" } as const;
export type CallParty = keyof typeof CALL_PARTIES;
export const CALL_PARTY_CODES = Object.keys(CALL_PARTIES) as [CallParty, ...CallParty[]];

interface CallResultRule {
  label: string;
  parties: readonly CallParty[];
  /** ما يُكتب معها */
  needs?: "date" | "phone" | "note" | "cash";
  /** جواب لا معنى له في غير هذه المهمة */
  only?: FollowUpKind;
  /** ما يحدث بعدها: موعد، أو راجع، أو اتصال بالطرف الآخر، أو إعادة المحاولة، أو تنتهي المهمة، أو قضية */
  next: "date" | "return" | "other_party" | "again" | "done" | "case";
}

export const CALL_RESULTS = {
  date_set: { label: "ثبّت موعداً", parties: ["customer"], needs: "date", next: "date" },
  address_given: { label: "أوضح العنوان", parties: ["customer"], needs: "note", next: "done" },
  merchant_date: { label: "نحاول مرة أخرى", parties: ["merchant"], needs: "date", next: "date" },
  new_phone: {
    label: "أعطى رقماً آخر",
    parties: ["merchant"],
    needs: "phone",
    next: "other_party",
  },
  no_answer: { label: "لم يرد", parties: ["customer", "merchant"], next: "again" },
  phone_off: { label: "مغلق", parties: ["customer", "merchant"], next: "again" },
  wrong_number: { label: "رقم خطأ", parties: ["customer"], next: "other_party" },
  wants_merchant: { label: "يريد التاجر", parties: ["customer"], next: "other_party" },
  refused_on_arrival: { label: "رفض بعد الوصول", parties: ["customer"], next: "return" },
  never_ordered: { label: "لم يطلب أصلاً", parties: ["customer"], next: "return" },
  our_fault: { label: "السبب منا أو من التاجر", parties: ["customer"], next: "other_party" },
  refused_amount: {
    label: "رفض المبلغ الأقل",
    parties: ["merchant"],
    only: "carrier_partial",
    needs: "cash",
    next: "case",
  },
  merchant_return: { label: "يريدها راجعة", parties: ["merchant"], next: "return" },
} as const satisfies Record<string, CallResultRule>;
export type CallResult = keyof typeof CALL_RESULTS;
export const CALL_RESULT_CODES = Object.keys(CALL_RESULTS) as [CallResult, ...CallResult[]];
export const callResult = (code: CallResult): CallResultRule => CALL_RESULTS[code];

/** تكلمنا مع أحد. ما لم يُرد عليه، أو كان رقمه خطأ، اتصال بلا جواب */
export const isReached = (code: CallResult): boolean =>
  callResult(code).next !== "again" && code !== "wrong_number";

/** الرفض وحده يحتاج تفصيلاً، فيُسأل عنه بعد اختياره */
export const REFUSALS = ["refused_on_arrival", "never_ordered", "our_fault"] as const;
export const isRefusal = (code: CallResult): boolean =>
  (REFUSALS as readonly CallResult[]).includes(code);
/** سلّمت الشركة قسماً منها: لا موعد ولا راجع حتى يُعرف جواب التاجر، فإما وافق أو فُتحت قضية */
export const mayAnswer = (result: CallResult, party: CallParty, kind: FollowUpKind | null) => {
  const { parties, only, next } = callResult(result);
  if (!parties.includes(party) || (only && only !== kind)) return false;
  if (kind !== "carrier_partial") return true;
  return party === "merchant" && (only === kind || next === "again");
};
export const resultsFor = (party: CallParty, kind: FollowUpKind): CallResult[] =>
  CALL_RESULT_CODES.filter((code) => mayAnswer(code, party, kind));

/** ثلاث محاولات خلال يومين في أوقات مختلفة، بدقائق الدوام بين كل اتصال والذي بعده */
export const CALLS = 3;
export const CALL_GAPS: readonly number[] = [120, 480];
/** اتصال قبلها لا يُعدّ محاولة ثانية */
export const CALL_GAP_MINUTES = 120;
/** بعد هذه المحاولة نطلب من التاجر رقماً آخر */
export const ASK_MERCHANT_AFTER = 2;

/** كم تبقى المهمة لمن أخذها، ثم تعود إلى القائمة */
export const holdMinutes = (kind: FollowUpKind): number => (kind === "courier_waiting" ? 5 : 60);

/** ترتيب القائمة. الأصغر أولاً، وفي الدرجة الواحدة الأقدم أولاً */
export function rankOf(task: { kind: FollowUpKind; attempts: number; unanswered: number }): number {
  switch (task.kind) {
    case "courier_waiting":
      return 1;
    case "high_value":
    case "carrier_partial":
      return 2;
    case "asked":
      return 3;
    case "no_answer":
      return task.attempts > 1 || task.unanswered > 0 ? 3 : 5;
    case "confirm_return":
      return 4;
    default:
      return 5;
  }
}

const BY_REASON: Record<FailureReason, FollowUpKind | null> = {
  no_answer: "no_answer",
  phone_off: "no_answer",
  not_available: "no_answer",
  wrong_number: "wrong_number",
  address_problem: "address",
  refused: "refused",
  unsuitable_product: "refused",
  price_difference: "refused",
  courier_problem: "refused",
  // لهذين قضية، والتي أوقفها التاجر تعود بلا اتصال
  damaged_or_missing: null,
  wrong_content: null,
  stopped_by_merchant: null,
  // نتفق معه على موعد يكون هاتفه فيه معه
  no_code: "high_value",
};

export const followsUp = (reason: FailureReason): boolean => BY_REASON[reason] !== null;

/** ما تفتحه زيارة فشلت، أو null إذا لا اتصال بعدها */
export function followUpAfter(
  s: Priced & { failureReason: FailureReason | null; attempts: number },
  rules: Pick<WorkRules, "keepValue" | "maxVisits">,
): FollowUpKind | null {
  const kind = s.failureReason && BY_REASON[s.failureReason];
  if (!kind) return null;
  if (shipmentValue(s) > rules.keepValue) return "high_value";
  return s.attempts >= rules.maxVisits ? "confirm_return" : kind;
}

/** زارها المندوب كل زياراتها وفشلت كلها. هذا وحده يكفي لتأكيد الراجع بلا جواب من أحد */
export const visitsProven = (
  s: { attempts: number; attemptFailedAt: Date | null; postponedTo: string | null },
  rules: Pick<WorkRules, "maxVisits">,
): boolean => s.attempts >= rules.maxVisits && s.attemptFailedAt !== null && s.postponedTo === null;

export const FOLLOW_UP_OUTCOMES = {
  date: "ثُبّت موعد",
  address: "وضح العنوان",
  return: "تأكد الراجع",
  unreached: "لم يصل إليه أحد",
  delivered: "سُلّمت",
  answered: "رد التاجر",
  case: "فُتحت لها قضية",
  stopped: "توقفت لسبب آخر",
} as const;
export type FollowUpOutcome = keyof typeof FOLLOW_UP_OUTCOMES;
export const FOLLOW_UP_OUTCOME_CODES = Object.keys(FOLLOW_UP_OUTCOMES) as [
  FollowUpOutcome,
  ...FollowUpOutcome[],
];
