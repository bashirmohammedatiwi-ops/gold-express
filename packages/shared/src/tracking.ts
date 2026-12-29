/** صفحة الزبون من رابط شحنته: ماذا يقرأ في كل حال، وعمّ يبلّغ. مشكلة جديدة سطر هنا وحده */
import { formatDate } from "./format.ts";
import { BETWEEN_BRANCHES, journeyStep } from "./journey.ts";
import type { CaseKind } from "./problems.ts";
import type { Direction, Status } from "./shipment.ts";
import { DELIVERED_STATUSES } from "./shipment.ts";
import type { TicketStatus, TicketTopic } from "./tickets.ts";
import { addDays, WEEKDAYS } from "./work-days.ts";

export interface TrackFacts {
  status: Status;
  direction: Direction;
  returnDecided: boolean;
  /** أُلغي نقل فرعها من النظام القديم، فرجعت إليه وبطل رقمها هنا */
  isUnmoved: boolean;
  /** نبحث عنها الآن */
  isMissing: boolean;
  /** مررنا به ولم يستلمها، في زيارتها الأخيرة */
  hasFailed: boolean;
  /** اليوم الذي نصل فيه. null إذا لم تصل فرعه بعد */
  comesOn: string | null;
  today: string;
}
/** ما يحتاجه خط خطواتها */
export type TrackPlace = Pick<
  TrackFacts,
  "status" | "direction" | "returnDecided" | "isUnmoved" | "isMissing"
> & {
  /** تُسلَّم من فرع غير الذي استلمها */
  crossesBranches: boolean;
  /** وصلت مخزن فرع وجهتها */
  hasArrived: boolean;
};
/** أين طلبه بكلامه. «الاستلام» عندنا من التاجر، ويقرؤه الزبون استلامه هو */
const CUSTOMER_STEPS = ["المتجر", "المخزن", "بين المدن", "المندوب", "عندك"] as const;
export interface TrackStep {
  label: string;
  state: "done" | "now" | "next";
}

/** null لما توقف طريقه أو انعكس: الخط يقول إلى أين تتقدم، وهذه لا تتقدم */
export function trackSteps(s: TrackPlace): TrackStep[] | null {
  const isStopped = s.isUnmoved || s.isMissing || ["lost", "cancelled"].includes(s.status);
  const isDone = isDelivered(s.status);
  if (isStopped || (!isDone && (s.direction === "return" || s.returnDecided))) return null;
  const at = journeyStep(s.status, s.crossesBranches && s.hasArrived);
  return CUSTOMER_STEPS.map((label, step) => ({
    label,
    state: step < at ? ("done" as const) : step === at ? ("now" as const) : ("next" as const),
  })).filter((_, step) => s.crossesBranches || step !== BETWEEN_BRANCHES);
}

export interface TrackState {
  title: string;
  note: string | null;
}

/** بكلام الزبون: لا يقرأ ما بيننا وبين المتجر، ولا أسماء الفروع والمخازن */
export function trackState(s: TrackFacts): TrackState {
  if (s.isUnmoved) {
    return { title: "طلبك ما زال في طريقه", note: "تغيّر رقم متابعته. اسأل المتجر عن موعده" };
  }
  const ended = ENDED[s.status];
  if (ended) return ended;
  if (s.direction === "return" || s.returnDecided) {
    return { title: "طلبك راجع إلى المتجر", note: "إذا ما زلت تريده، تواصل مع المتجر" };
  }
  if (s.isMissing) {
    return { title: "طلبك متأخر", note: "نتحقق من مكانه الآن، ونخبر المتجر بالموعد الجديد" };
  }
  if (s.comesOn) {
    return {
      title: comingOn(s.comesOn, s.today),
      note: s.hasFailed ? "لم نستطع تسليمك في آخر مرة، ونعيد المحاولة" : null,
    };
  }
  return s.status === "new"
    ? { title: "المتجر يجهّز طلبك", note: "يبدأ التوصيل عندما نستلمه من المتجر" }
    : { title: "طلبك في الطريق إلى مدينتك", note: "يظهر هنا يوم وصوله إليك" };
}
/** طرد آخر من طلبه، في سطر واحد */
export function trackParcel(s: Pick<TrackFacts, "status" | "direction" | "returnDecided">) {
  if (s.status === "delivered" || s.status === "partially_delivered") return "وصلك";
  if (s.status === "cancelled") return "أُلغي";
  if (s.status === "lost") return "لم نستطع إيصاله";
  if (s.status === "returned" || s.direction === "return" || s.returnDecided) {
    return "راجع إلى المتجر";
  }
  if (s.status === "new") return "عند المتجر";
  return s.status === "out_for_delivery" ? "مع المندوب" : "في الطريق إليك";
}

const ENDED: Partial<Record<Status, TrackState>> = {
  delivered: { title: "وصلك طلبك", note: null },
  partially_delivered: { title: "وصلك قسم من طلبك", note: "والباقي رجع إلى المتجر" },
  returned: { title: "رجع طلبك إلى المتجر", note: "إذا ما زلت تريده، تواصل مع المتجر" },
  lost: { title: "لم نستطع إيصال طلبك", note: "نأسف لذلك. أخبرنا المتجر، وهو يرتب معك البديل" },
  cancelled: { title: "أُلغي هذا الطلب", note: "اسأل المتجر إذا لم تطلب إلغاءه" },
};

function comingOn(day: string, today: string): string {
  if (day <= today) return "يصلك اليوم";
  return day === addDays(today, 1) ? "يصلك غداً" : `يصلك ${trackDay(day)}`;
}
/** السبت 3 كانون الثاني */
export const trackDay = (day: string): string =>
  `${WEEKDAYS[new Date(day).getUTCDay()]} ${formatDate(day).replace(/ \d{4}$/, "")}`;

export const isDelivered = (status: Status): boolean =>
  DELIVERED_STATUSES.some((delivered) => delivered === status);

/** بعد انتهاء الشحنة تبقى أزرار المشاكل والوصل هذه المدة */
export const TRACK_DAYS = 30;

interface CustomerProblem {
  label: string;
  hint: string | null;
  topic: TicketTopic;
  /** تُفتح قضيتها في اللحظة نفسها */
  claim?: CaseKind;
  /** delivered بعد التسليم، وcourier إذا خرج بها مندوب، وany دائماً */
  when: "delivered" | "courier" | "any";
  needsText?: true;
  /** ما نفعله بعد البلاغ */
  next: string;
}
export const CUSTOMER_PROBLEMS = {
  not_received: {
    label: "لم أستلمه",
    hint: "مكتوب أنه وصل، ولم يصلني",
    topic: "lost",
    claim: "denied_delivery",
    when: "delivered",
    next: "نراجع موقع التسليم وإثباته، ونسألك ونسأل المندوب كل واحد لوحده. ثم نخبرك ونخبر المتجر بالنتيجة.",
  },
  damaged: {
    label: "وصل تالفاً أو ناقصاً",
    hint: null,
    topic: "damaged",
    claim: "damaged_at_door",
    when: "delivered",
    next: "نقارنه بحاله عندما استلمناه من المتجر، ونخبر المتجر ليرتب معك البديل أو المبلغ.",
  },
  overcharged: {
    label: "دفعت أكثر من المبلغ",
    hint: "المبلغ الصحيح مكتوب في هذه الصفحة",
    topic: "money",
    claim: "overcharged",
    when: "delivered",
    needsText: true,
    next: "نسأل المندوب ونراجع نقده. وما دفعته زيادة يرجع إليك.",
  },
  courier: {
    label: "شكوى على المندوب",
    hint: "لا يراها المندوب",
    topic: "complaint",
    when: "courier",
    needsText: true,
    next: "يقرؤها مديره وحده، ويرد عليك.",
  },
  other: {
    label: "شيء آخر",
    hint: null,
    topic: "other",
    when: "any",
    needsText: true,
    next: "يقرؤها موظف المتابعة ويرد عليك هنا، أو يتصل بك.",
  },
} as const satisfies Record<string, CustomerProblem>;
export type CustomerProblemKind = keyof typeof CUSTOMER_PROBLEMS;
export const CUSTOMER_PROBLEM_KINDS = Object.keys(CUSTOMER_PROBLEMS) as [
  CustomerProblemKind,
  ...CustomerProblemKind[],
];
export const customerProblemOf = (kind: CustomerProblemKind): CustomerProblem =>
  CUSTOMER_PROBLEMS[kind];

export function problemsFor(s: { status: Status; hasCourier: boolean; daysOver: number | null }) {
  // قبل أن نستلمها لا شيء عندنا نُسأل عنه
  if (s.status === "new" || s.status === "cancelled") return [];
  if (s.daysOver !== null && s.daysOver > TRACK_DAYS) return [];
  return CUSTOMER_PROBLEM_KINDS.filter((kind) => {
    const { when } = customerProblemOf(kind);
    if (when === "delivered") return isDelivered(s.status);
    return when === "any" || s.hasCourier;
  });
}

/** بلاغات الشحنة الواحدة خلال 24 ساعة */
export const TRACK_REPORTS_PER_DAY = 5;
/** كل ما يُكتب في بلاغاتها خلال 24 ساعة، فلا يملأ أحد التذكرة بالرابط */
export const TRACK_NOTES_PER_DAY = 20;
/** بعدها يتوقف البلاغ والوصل على هذا الرابط، حتى يفتحه موظف */
export const TRACK_TRIES = 5;

/** مرحلة البلاغ بكلام الزبون */
export const TRACK_REPORT_LABELS: Record<TicketStatus, string> = {
  open: "ننظر فيه",
  waiting: "ننتظر ردك",
  in_case: "نتحقق الآن مما حدث",
  solved: "أجبنا عنه",
  closed: "انتهى",
};
