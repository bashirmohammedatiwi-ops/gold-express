/** أرقام عمل الفروع. قيم أولية تغيّرها الإدارة للشركة كلها أو لفرع واحد، بلا تعديل في الكود */

interface NumberRule {
  label: string;
  unit: string;
  initial: number;
  min: number;
  max: number;
}

export const WORK_RULES = {
  postponeDays: { label: "أيام التأجيل كلها للشحنة", unit: "أيام", initial: 3, min: 1, max: 30 },
  maxVisits: { label: "زيارات الشحنة قبل أن تعود", unit: "زيارات", initial: 3, min: 1, max: 10 },
  keepDays: { label: "بقاء الشحنة مع المندوب", unit: "أيام عمل", initial: 4, min: 1, max: 30 },
  keepWarnDay: { label: "تنبيه المتابعة في اليوم", unit: "من بقائها", initial: 3, min: 1, max: 30 },
  keepCount: { label: "الباقي مع كل مندوب", unit: "شحنة", initial: 15, min: 0, max: 500 },
  keepTotal: {
    label: "قيمة الباقي مع كل مندوب",
    unit: "د.ع",
    initial: 3_000_000,
    min: 0,
    max: 1_000_000_000,
  },
  keepValue: {
    label: "أعلى قيمة لشحنة تبيت معه",
    unit: "د.ع",
    initial: 1_000_000,
    min: 0,
    max: 1_000_000_000,
  },
  courierLoad: { label: "حمولة المندوب في اليوم", unit: "شحنة", initial: 40, min: 1, max: 500 },
  idleHours: { label: "شحنة في المخزن بلا حركة", unit: "ساعة", initial: 24, min: 1, max: 720 },
  acceptHours: {
    label: "مندوب لم يوافق على قائمته",
    unit: "ساعات",
    initial: 2,
    min: 1,
    max: 12,
  },
  lateTripHours: { label: "رحلة تأخرت عن موعدها", unit: "ساعات", initial: 6, min: 1, max: 240 },
  courierCommission: {
    label: "عمولة المندوب عن كل تسليم",
    unit: "د.ع",
    initial: 2000,
    min: 0,
    max: 100_000,
  },
  cashAnswerMinutes: {
    label: "انتظار جواب المندوب عن فرق نقده",
    unit: "دقائق",
    initial: 10,
    min: 0,
    max: 120,
  },
  waiveLimit: {
    label: "أكبر نقص يعفيه مدير الفرع",
    unit: "د.ع",
    initial: 50_000,
    min: 0,
    max: 100_000_000,
  },
  payoutLimit: {
    label: "دفعة تاجر تكفيها موافقة واحدة",
    unit: "د.ع",
    initial: 2_000_000,
    min: 0,
    max: 1_000_000_000,
  },
  payoutMinimum: {
    label: "أقل دفعة لتاجر",
    unit: "د.ع",
    initial: 25_000,
    min: 0,
    max: 1_000_000,
  },
  operatingFloat: {
    label: "نقد يبقى في الفرع بعد التوريد",
    unit: "د.ع",
    initial: 500_000,
    min: 0,
    max: 1_000_000_000,
  },
  branchCashLimit: {
    label: "نقد في الفرع يوجب التوريد",
    unit: "د.ع",
    initial: 15_000_000,
    min: 0,
    max: 100_000_000_000,
  },
  transferHours: { label: "نقد في الطريق لم يُستلم", unit: "ساعة", initial: 24, min: 1, max: 240 },
  expenseLimit: {
    label: "مصروف يوافق عليه مدير الفرع",
    unit: "د.ع",
    initial: 100_000,
    min: 0,
    max: 1_000_000_000,
  },
  absenceHours: {
    label: "مندوب انقطع قبل إقفال حسابه إدارياً",
    unit: "ساعة",
    initial: 24,
    min: 1,
    max: 240,
  },
  returnFee: { label: "أجرة الراجع على التاجر", unit: "د.ع", initial: 0, min: 0, max: 100_000 },
  earlyPayCeiling: {
    label: "أعلى سقف يُقترح للدفع عند التسليم",
    unit: "د.ع",
    initial: 1_000_000,
    min: 0,
    max: 1_000_000_000,
  },
  earlyPayDays: {
    label: "مدة العمل معنا قبل الدفع عند التسليم",
    unit: "يوم",
    initial: 90,
    min: 0,
    max: 1000,
  },
  earlyPayDelivered: {
    label: "شحنات الشهر قبل الدفع عند التسليم",
    unit: "شحنة",
    initial: 100,
    min: 0,
    max: 100_000,
  },
  earlyPayReturnRate: {
    label: "أعلى راجع لتاجر عند التسليم",
    unit: "%",
    initial: 20,
    min: 0,
    max: 100,
  },
  earlyPayDebtDays: {
    label: "دين يوقف الدفع عند التسليم",
    unit: "أيام",
    initial: 7,
    min: 1,
    max: 90,
  },
  earlyPayCancels: {
    label: "إلغاء تسليمات مدفوعة يوقف الدفع عند التسليم",
    unit: "في 30 يوماً",
    initial: 3,
    min: 1,
    max: 1000,
  },
  earlyPayNotice: {
    label: "إشعار التاجر قبل الرجوع عن الدفع عند التسليم",
    unit: "أيام عمل",
    initial: 3,
    min: 0,
    max: 30,
  },
  openTripHours: { label: "رحلة وصلت ولم تُطابق", unit: "ساعات", initial: 3, min: 1, max: 72 },
} as const satisfies Record<string, NumberRule>;

export type WorkRule = keyof typeof WORK_RULES;
export const WORK_RULE_CODES = Object.keys(WORK_RULES) as WorkRule[];
export type WorkRules = Record<WorkRule, number>;

export const INITIAL_WORK_RULES = Object.fromEntries(
  WORK_RULE_CODES.map((code) => [code, WORK_RULES[code].initial]),
) as WorkRules;
