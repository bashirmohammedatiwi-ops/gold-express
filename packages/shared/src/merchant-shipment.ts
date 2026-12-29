/** الشحنة بكلام التاجر: حالها، وما ينتظره منه، وشروط إنشائها من تطبيقه */
import { reasonShown } from "./reasons.ts";
import { type Direction, type FailureReason, FINAL_STATUSES, type Status } from "./shipment.ts";

/** أقسام القائمة عنده. الشحنة في قسم واحد، و«تحتاجك» تجمع من الجارية ما يوقفه نقص */
export const OWN_VIEWS = {
  needs: "تحتاجك",
  running: "جارية",
  returning: "راجعة",
  delivered: "سُلّمت",
  ended: "انتهت بلا تسليم",
} as const;
export type OwnView = keyof typeof OWN_VIEWS;
export const OWN_VIEW_CODES = Object.keys(OWN_VIEWS) as [OwnView, ...OwnView[]];

/** ما يوقفها حتى يجيب */
export const OWN_NEEDS = {
  phone: "رقم الهاتف خطأ",
  address: "العنوان ناقص",
  answer: "تنتظر جوابك",
  amount: "تنتظر موافقتك على المبلغ",
  below_fee: "المبلغ أقل من الأجرة",
} as const;
export type OwnNeed = keyof typeof OWN_NEEDS;
export const OWN_NEED_CODES = Object.keys(OWN_NEEDS) as [OwnNeed, ...OwnNeed[]];

/** لون الحال على الشاشة */
export const OWN_TONES = ["plain", "moving", "waiting", "good", "returning", "bad"] as const;
export type OwnTone = (typeof OWN_TONES)[number];

interface OwnFacts {
  status: Status;
  direction: Direction;
  returnDecided: boolean;
  failureReason: FailureReason | null;
  reasonText?: string | null;
  /** null إذا لا ينتظر منه شيئاً */
  need: OwnNeed | null;
  isPostponed: boolean;
  /** أبقاها التاجر عنده */
  isHeldBack?: boolean;
}

/** النص يأتي من السيرفر، فتفهمه نسخة قديمة من التطبيق أيضاً */
export function ownState(s: OwnFacts): { title: string; tone: OwnTone } {
  const isOpen = !FINAL_STATUSES.includes(s.status);
  if (s.need) return { title: OWN_NEEDS[s.need], tone: "waiting" };
  if (isOpen && (s.direction === "return" || s.returnDecided)) {
    return { title: "راجعة إليك", tone: "returning" };
  }
  if (s.isHeldBack) return { title: "أبقيتها عندك", tone: "plain" };
  if (s.isPostponed && (s.status === "at_warehouse" || s.status === "out_for_delivery")) {
    return { title: "مؤجلة", tone: "moving" };
  }
  if (s.status === "out_for_delivery" && s.failureReason) {
    return { title: `لم تُسلَّم: ${reasonShown(s)}`, tone: "moving" };
  }
  return STATES[s.status];
}
const STATES: Record<Status, { title: string; tone: OwnTone }> = {
  new: { title: "جاهزة للاستلام", tone: "plain" },
  picked_up: { title: "استلمناها منك", tone: "plain" },
  at_warehouse: { title: "في المخزن", tone: "plain" },
  in_transit: { title: "بين الفروع", tone: "plain" },
  out_for_delivery: { title: "خرجت للتوصيل", tone: "moving" },
  delivered: { title: "سُلّمت", tone: "good" },
  partially_delivered: { title: "سُلّم جزء منها", tone: "good" },
  returned: { title: "رجعت إليك", tone: "returning" },
  lost: { title: "مفقودة أو تالفة", tone: "bad" },
  cancelled: { title: "ملغاة", tone: "bad" },
};

/** خطواتها من يد التاجر إلى يد الزبون، بترتيبها */
export const OWN_STAGES = {
  yours: "عندك",
  taken: "استلمناها",
  stored: "المخزن",
  courier: "المندوب",
  done: "التسليم",
} as const;
export type OwnStage = keyof typeof OWN_STAGES;
export const OWN_STAGE_CODES = Object.keys(OWN_STAGES) as [OwnStage, ...OwnStage[]];
const STAGE_OF: Partial<Record<Status, OwnStage>> = {
  new: "yours",
  picked_up: "taken",
  at_warehouse: "stored",
  in_transit: "stored",
  out_for_delivery: "courier",
  delivered: "done",
  partially_delivered: "done",
};
/** null لما لا يمشي إلى الزبون: راجعة أو ملغاة أو مفقودة */
export function ownStage(
  s: Pick<OwnFacts, "status" | "direction" | "returnDecided">,
): OwnStage | null {
  if (s.direction === "return" || s.returnDecided) return null;
  return STAGE_OF[s.status] ?? null;
}

interface ForCustomer {
  number: string;
  merchantName: string;
  status: Status;
  isComingBack: boolean;
  codAmount: number;
  courierName: string | null;
  /** يومها المتفق عليه، مكتوباً */
  day: string | null;
  /** صفحته: يتابع منها ويختار يومه ويبلّغ */
  link: string;
}

/** ما يرسله التاجر إلى زبونه. null عندما لا خبر ينفعه، فلا يصله ما هو بيننا وبين التاجر */
export function customerText(s: ForCustomer): string | null {
  const line = s.isComingBack ? null : lineFor(s);
  if (!line) return null;
  const due =
    s.codAmount === 0 ? "مدفوع مسبقاً" : `المبلغ ${s.codAmount.toLocaleString("en")} دينار`;
  return `طلبك من ${s.merchantName} ${line}. ${due}. رقم الشحنة ${s.number}. تابعه من هنا: ${s.link}`;
}
function lineFor({ status, courierName, day }: ForCustomer): string | null {
  if (status === "new") return "جاهز، ويستلمه مندوب التوصيل قريباً";
  if (day && (status === "at_warehouse" || status === "out_for_delivery")) {
    return `موعد توصيله ${day}`;
  }
  if (status === "out_for_delivery") {
    return `خرج للتوصيل${courierName ? ` مع المندوب ${courierName}` : ""}`;
  }
  return ["picked_up", "at_warehouse", "in_transit"].includes(status) ? "في الطريق إليك" : null;
}

/** أصغر ورقة نقد متداولة */
export const CASH_STEP = 250;
export const LEAST_AMOUNT = 1000;
/** فوقها يُعوَّض التاجر بقيمتها المعلنة، فلا تمر بلا قيمة */
export const VALUE_NEEDED_ABOVE = 250_000;

/** null إذا كان المبلغ مقبولاً. الصفر للمدفوعة مسبقاً */
export function amountProblem(amount: number): string | null {
  if (amount === 0) return null;
  if (amount < LEAST_AMOUNT) {
    return `${amount} أم ${(amount * LEAST_AMOUNT).toLocaleString("en")}؟ اكتب المبلغ كاملاً`;
  }
  return amount % CASH_STEP === 0 ? null : "المبلغ من مضاعفات 250";
}

export const needsValue = (codAmount: number): boolean =>
  codAmount === 0 || codAmount > VALUE_NEEDED_ABOVE;

export function valueProblem(codAmount: number, value: number | null): string | null {
  if (value === null) {
    if (!needsValue(codAmount)) return null;
    return codAmount === 0
      ? "اكتب قيمة البضاعة، لأن الشحنة بلا مبلغ"
      : "اكتب قيمة البضاعة، لأن المبلغ فوق 250,000";
  }
  if (value < codAmount || value === 0) return "قيمة البضاعة لا تقل عن المبلغ";
  return amountProblem(value);
}
