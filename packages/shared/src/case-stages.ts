/** مراحل القضية من فتحها إلى إغلاقها، ومن تصعد إليه، ومهلها */
import type { Allowance } from "./deadlines.ts";
import type { CaseKind, Desk } from "./problems.ts";

export const CASE_STAGES = {
  open: "مفتوحة",
  investigating: "قيد التحقيق",
  waiting: "تنتظر غيرنا",
  deciding: "تنتظر قراراً",
  decided: "حُسمت، وتُنفذ",
  closed: "مغلقة",
} as const;
export type CaseStage = keyof typeof CASE_STAGES;
/** نقص بدأ إجراء تحميله ينتظره حتى ينتهي */
export const isBeingCharged = ({ kind, stage }: { kind: CaseKind; stage: CaseStage }): boolean =>
  kind === "cash_shortage" && stage === "decided";

/** ما يُكتب عن حال قضية مفتوحة */
export const stageLabel = (about: { kind: CaseKind; stage: CaseStage }): string =>
  isBeingCharged(about) ? "تنتظر قرار الخصم على موظف" : CASE_STAGES[about.stage];
export const CASE_STAGE_CODES = Object.keys(CASE_STAGES) as [CaseStage, ...CaseStage[]];

export const WAITING_FOR = {
  merchant: "التاجر",
  customer: "الزبون",
  courier: "المندوب",
  branch: "فرع آخر",
  outside: "جهة خارج الشركة",
} as const;
export type WaitingFor = keyof typeof WAITING_FOR;
export const WAITING_FOR_CODES = Object.keys(WAITING_FOR) as [WaitingFor, ...WaitingFor[]];

/** بعد أي مهلة تنتقل إلى من فوق صاحبها */
export const ESCALATION_LEVELS = [
  "صاحبها",
  "مدير الفرع",
  "مدير الإقليم",
  "الإدارة العامة",
] as const;
export const TOP_LEVEL = ESCALATION_LEVELS.length - 1;
/** أول درجة تبدأ منها. ما يخص المدير أو الإدارة لا يبدأ من موظف */
export const firstLevel = (desk: Desk): number =>
  desk === "company" ? TOP_LEVEL : desk === "manager" ? 1 : 0;

/** بعدها تُحسم بما فيها من دليل */
export const WAITING_HOURS = 48;
export const REOPEN_DAYS = 7;
/** مهلة صاحب القرار بعد اكتمال الدليل */
export const DECISION_ALLOWANCE: Allowance = { clock: "days", days: 2 };
