/**
 * أسباب عدم التسليم والتأجيل بيانات تكتبها الإدارة، لا أسطر في الكود. كل سبب لعدم التسليم يُعامل
 * كواحد من معاني FAILURE_REASONS: به تُعرف المتابعة والقضية والصور، وهو ما تفهمه النسخ القديمة
 * من التطبيق والأنظمة المربوطة. والتفصيل تحت سببه يأخذ معناه.
 */
import { followsUp } from "./follow-ups.ts";
import { FAILURE_REASONS, type FailureReason } from "./shipment.ts";

export const REASON_KINDS = { failure: "لم تُسلَّم", postpone: "أُجّلت" } as const;
export type ReasonKind = keyof typeof REASON_KINDS;
export const REASON_KIND_CODES = Object.keys(REASON_KINDS) as [ReasonKind, ...ReasonKind[]];

/** ما يحدث بعد تسجيله بلا أن يتصل أحد */
export const REASON_ACTIONS = {
  none: "يتصل موظف المتابعة",
  retry: "تُعاد المحاولة وحدها",
  return: "يتأكد الراجع وحده بعد آخر زيارة",
} as const;
export type ReasonAction = keyof typeof REASON_ACTIONS;
export const REASON_ACTION_CODES = Object.keys(REASON_ACTIONS) as [ReasonAction, ...ReasonAction[]];

export const REASON_LIMITS = { label: 60, waitHours: 72, times: 5 } as const;

/** ما لا اتصال بعده لا عمل تلقائي له: قضيته أو قرار التاجر أو رمزه يحكمه */
export const mayActAlone = (code: FailureReason | null): boolean =>
  code !== null && code !== "no_code" && followsUp(code);

/** كما يُقرأ في كل شاشة وملف */
export const reasonText = (main: string, detail: string | null): string =>
  detail === null ? main : `${main}: ${detail}`;

/** نص السبب المكتوب على الشحنة. وما كُتب قبل أن تصير الأسباب بيانات يأخذ نص معناه */
export const reasonShown = (s: {
  failureReason: FailureReason | null;
  /** ما لا يُعطى يأخذ نص معناه */
  reasonText?: string | null | undefined;
}): string | null => s.reasonText ?? (s.failureReason && FAILURE_REASONS[s.failureReason]);
