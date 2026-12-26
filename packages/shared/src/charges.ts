/**
 * تحميل موظف مبلغاً. الأصل أن الشركة تتحمل، ولا يُحمّل أحد إلا بتعمد أو إهمال جسيم ثبت:
 * يصله السبب ويرد، ثم يقرر غير مديره المباشر، ثم يعترض مرة واحدة ينظر فيها من لم يقرر.
 * ولا يصير المبلغ ديناً إلا بموافقته المكتوبة أو بحكم.
 */
import type { Allowance } from "./deadlines.ts";
import type { Line } from "./money.ts";

export const CHARGE_FAULTS = {
  gross_negligence: "إهمال جسيم",
  deliberate: "تعمد",
} as const;
export type ChargeFault = keyof typeof CHARGE_FAULTS;
export const CHARGE_FAULT_CODES = Object.keys(CHARGE_FAULTS) as [ChargeFault, ...ChargeFault[]];

/** ومنها ما لا إجراء فيه: دين وقّع عليه قبل نقل فرعه من النظام القديم */
export const CHARGE_GROUNDS = { ...CHARGE_FAULTS, signed_debt: "دين وقّع عليه" } as const;
export type ChargeGround = keyof typeof CHARGE_GROUNDS;
export const CHARGE_GROUND_CODES = Object.keys(CHARGE_GROUNDS) as [ChargeGround, ...ChargeGround[]];

export const CHARGE_STAGES = {
  reply: "ينتظر رده",
  decision: "ينتظر القرار الأول",
  objection: "له أن يعترض",
  review: "اعتراضه قيد النظر",
  consent: "ينتظر موافقته المكتوبة",
  instalments: "يسدد أقساطه",
  refund: "له مال عندنا",
  settled: "انتهى",
  dropped: "لم يُحمَّل شيئاً",
} as const;
export type ChargeStage = keyof typeof CHARGE_STAGES;
export const CHARGE_STAGE_CODES = Object.keys(CHARGE_STAGES) as [ChargeStage, ...ChargeStage[]];
/** قبل أن يصير المبلغ ديناً */
export const BEFORE_DEBT = ["reply", "decision", "objection", "review", "consent"] as const;
export const isBeforeDebt = (stage: ChargeStage): boolean =>
  (BEFORE_DEBT as readonly ChargeStage[]).includes(stage);

export const CHARGE_STEPS = {
  reply: "سجل رد الموظف",
  decide: "قرّر المبلغ والأقساط",
  drop: "لا يتحمل شيئاً",
  object: "اعترض",
  review: "القرار النهائي",
  agree: "وافق على السداد",
  rule: "صدر حكم",
  pay: "دفع نقداً",
  deduct: "اخصم من عمولته",
  refund: "أعد إليه ماله",
} as const;
export type ChargeStep = keyof typeof CHARGE_STEPS;
export const CHARGE_STEP_CODES = Object.keys(CHARGE_STEPS) as [ChargeStep, ...ChargeStep[]];

/** كلها أيام عمل، فأطول مدة تسعة أيام. مهلة القرار الأول تُعد من فتح الإجراء، ولو رد الموظف في يومه */
const days = (count: number): Allowance => ({ clock: "days", days: count });
export const CHARGE_ALLOWANCES = {
  reply: days(2),
  decision: days(3),
  objection: days(3),
  review: days(3),
} as const satisfies Partial<Record<ChargeStage, Allowance>>;

/** لا يأخذ ما على الموظف أكثر من هذا من أجر الشهر، مهما كثرت ديونه */
export const MOST_WAGE_SHARE = 0.2;
export const mostPerMonth = (wage: number): number => Math.floor(wage * MOST_WAGE_SHARE);
export const instalmentCount = (amount: number, instalment: number): number =>
  Math.ceil(amount / instalment);

export interface Debt {
  /** null قبل القرار */
  amount: number | null;
  /** ما سقط منه بعد أن وُجد النقد أو البضاعة */
  relieved: number;
  /** ما دفعه، بعد طرح ما عاد إليه */
  paid: number;
}
/** السالب مال له عندنا */
export const remainingOf = ({ amount, relieved, paid }: Debt): number =>
  (amount ?? 0) - relieved - paid;
export function stageOfDebt(debt: Debt): "instalments" | "refund" | "settled" {
  const remaining = remainingOf(debt);
  if (remaining === 0) return "settled";
  return remaining > 0 ? "instalments" : "refund";
}

/** ت7 ب: ما تحمّله دين عليه، والباقي من النقص على الشركة (ت7) */
export const shortageChargedLines = (
  userId: string,
  branchId: number | null,
  shortage: number,
  charged: number,
): Line[] =>
  [
    { account: "employee_debt", userId, change: charged } as const,
    { account: "difference_expense", branchId, change: shortage - charged } as const,
    { account: "difference", userId, change: -shortage } as const,
  ].filter(({ change }) => change !== 0);

/** ت2: يسترد من التعويض الذي دفعته الشركة. السالب لما سقط عنه */
export const compensationChargedLines = (
  userId: string,
  branchId: number,
  charged: number,
): Line[] => [
  { account: "employee_debt", userId, change: charged },
  { account: "compensation_recovery", branchId, change: charged },
];
