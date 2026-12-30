/** مطابقة كشف الشركة بما عندنا: ما تطابق، وما نقص عند أحدنا، وما اختلف وسببه */
import type { CarrierMeaning } from "./carriers.ts";

/** ما يحمله كشفها: ما انتهى في الفترة وحده، أو معه ما زال عندها */
export const RECONCILE_COVERS = {
  ended: { label: "ما انتهى في الفترة", about: "سُلّم أو رجع" },
  all: { label: "وما زال عندها أيضاً", about: "ينكشف ما بعهدتها ولا تذكره" },
} as const;
export type ReconcileCovers = keyof typeof RECONCILE_COVERS;
export const RECONCILE_COVERS_CODES = Object.keys(RECONCILE_COVERS) as [
  ReconcileCovers,
  ...ReconcileCovers[],
];

export const RECONCILE_SOURCES = {
  file: "ملفها",
  system: "نظامها",
  /** أرسله نظامها إلينا */
  sent: "أرسله نظامها",
} as const;
export type ReconcileSource = keyof typeof RECONCILE_SOURCES;
export const RECONCILE_SOURCE_CODES = Object.keys(RECONCILE_SOURCES) as [
  ReconcileSource,
  ...ReconcileSource[],
];

export const RECONCILE_OUTCOMES = {
  matched: "متطابقة",
  different: "مختلفة",
  missing_here: "ليست عندنا",
  missing_there: "ليست عندها",
} as const;
export type ReconcileOutcome = keyof typeof RECONCILE_OUTCOMES;
export const RECONCILE_OUTCOME_CODES = Object.keys(RECONCILE_OUTCOMES) as [
  ReconcileOutcome,
  ...ReconcileOutcome[],
];

export const RECONCILE_FIELDS = { state: "الحالة", amount: "المبلغ", fee: "الأجرة" } as const;
export type ReconcileField = keyof typeof RECONCILE_FIELDS;
export const RECONCILE_FIELD_CODES = Object.keys(RECONCILE_FIELDS) as [
  ReconcileField,
  ...ReconcileField[],
];

/** أين وصل عمل الفرق */
export const RECONCILE_STEPS = {
  open: "لم تُراجع",
  asked: "ننتظر جواب الشركة",
  answered: "أجابت الشركة",
  ours: "الصحيح عندنا",
  theirs: "الصحيح عندها",
} as const;
export type ReconcileStep = keyof typeof RECONCILE_STEPS;
export const RECONCILE_STEP_CODES = Object.keys(RECONCILE_STEPS) as [
  ReconcileStep,
  ...ReconcileStep[],
];
export const isReconciled = (step: ReconcileStep): boolean => step === "ours" || step === "theirs";
/** ما يختاره موظفنا. الجواب للشركة وحدها */
export const OUR_STEPS = ["open", "asked", "ours", "theirs"] as const satisfies ReconcileStep[];

/** حال الشحنة عند كل طرف بعد أن تُجمع حالاته الكثيرة */
export const SIDE_STATES = {
  open: "لم تنتهِ",
  delivered: "سُلّمت",
  returned: "رجعت",
  lost: "ضاعت",
} as const;
export type SideState = keyof typeof SIDE_STATES;
export const SIDE_STATE_CODES = Object.keys(SIDE_STATES) as [SideState, ...SideState[]];

const SIDE_OF: Partial<Record<CarrierMeaning, SideState>> = {
  delivered: "delivered",
  partial: "delivered",
  returned: "returned",
  lost: "lost",
};
export const sideOf = (meaning: CarrierMeaning): SideState => SIDE_OF[meaning] ?? "open";

/** لماذا اختلفنا، وما يُفعل بعده. السبب من وقائع الشحنة عندنا، لا تخميناً */
export const RECONCILE_REASONS = {
  unknown_number: ["لا نعرف هذا الرقم", "اطلب منها رقمنا على الملصق"],
  not_given: ["شحنتنا ولم نسلّمها إليها", "اسأل المخزن كيف وصلت إليها"],
  other_carrier: ["سلّمناها لشركة أخرى", "راجع قائمة التسليم مع الشركتين"],
  not_given_yet: ["في قائمتها ولم تُسلَّم إليها بعد", "أكمل قائمة التسليم إذا أخذتها"],
  taken_back: ["أُخرجت من قائمتها قبل التسليم", "اسألها أين هي الآن"],
  sent_to_us: ["شحنة أرسلتها هي إلينا", "حسابها فيما قبضناه لها، لا هنا"],
  repeated: ["مكررة في كشفها", "تُحسب مرة واحدة"],
  settled: ["دخلت تسوية سابقة", "ذكّرها برقم التسوية"],
  edge_day: ["انتهت في أول يوم من الفترة أو آخره", "ابحث عنها في كشف الفترة المجاورة"],
  by_staff: ["سجّلها موظفنا بعد أن سألها", "اسألها لماذا لم تكتبها"],
  still_there: ["عندنا ما زالت بعهدتها", "اسألها أين هي: قد تكون ضاعت"],
  not_listed: ["انتهت عندنا ولا يذكرها كشفها", "أرسل لها رقمها"],
  unknown_word: ["حالة لم نحدد معناها", "حدد معناها ثم طابق من جديد"],
  refused_news: ["وصل خبرها ولم يُطبَّق", "افتح ما رُفض من أخبارها"],
  not_scanned: ["قالت أعادتها ولم تصل مخزننا", "اسأل المخزن، ثم اسألها"],
  corrected: ["صحّحنا تسليمها بعد خبرها", "أخبرها بالتصحيح"],
  not_heard: ["لم يصلنا خبر منها", "سجّل ما حدث إذا ثبت"],
  behind: ["انتهت عندنا ولم تنتهِ عندها", "اطلب منها أن تحدّث حالتها"],
  each_side: ["كل طرف سجّل نتيجة غير الأخرى", "اسألها عن إثباتها"],
  on_hold: ["مبلغها موقوف ينتظر الحسم", "احسمه من حسابها"],
  decided: ["حُسم مبلغها بيننا", "أخبرها بالقرار"],
  part: ["سُلّم قسم منها", "قارن المبلغ المتفق عليه مع التاجر"],
  amount_changed: ["تغيّر مبلغها بعد أن استلمتها", "أخبرها بالمبلغ الجديد"],
  other_amount: ["قبضت غير مبلغنا", "أوقف مبلغها حتى يُحسم"],
  other_zone: ["حسبتها بأجرة المركز بدل الأطراف أو بالعكس", "راجع منطقة الزبون معها"],
  price_changed: ["سعرها تغيّر، وكل طرف حسب بسعر", "الأجرة كما كانت يوم سلّمناها"],
  other_fee: ["أجرة غير المتفق عليها", "راجع أسعارها المتفق عليها"],
} as const satisfies Record<string, readonly [string, string]>;
export type ReconcileReason = keyof typeof RECONCILE_REASONS;
export const RECONCILE_REASON_CODES = Object.keys(RECONCILE_REASONS) as [
  ReconcileReason,
  ...ReconcileReason[],
];
/** السبب نفسه كما تقرؤه الشركة من بوابتها ومن جواب نظامنا */
const REASONS_TO_THEM: Record<ReconcileReason, string> = {
  unknown_number: "لا نعرف هذا الرقم",
  not_given: "لم نسلّمكم هذه الشحنة",
  other_carrier: "سلّمناها لشركة أخرى",
  not_given_yet: "في قائمتكم ولم تستلموها بعد",
  taken_back: "أُخرجت من قائمتكم قبل التسليم",
  sent_to_us: "شحنة أرسلتموها إلينا، فحسابها غير هذا",
  repeated: "مكررة في كشفكم",
  settled: "دخلت تسوية سابقة بيننا",
  edge_day: "انتهت في أول يوم من الفترة أو آخره",
  by_staff: "سجّلناها بعد أن سألناكم، وليست في كشفكم",
  still_there: "عندنا ما زالت بعهدتكم، ولا يذكرها كشفكم",
  not_listed: "انتهت عندنا ولا يذكرها كشفكم",
  unknown_word: "كتبتم حالة لا نعرف معناها",
  refused_news: "وصل خبركم ولم يُقبل",
  not_scanned: "قلتم أعدتموها، ولم تصل مخزننا",
  corrected: "صُحّح تسليمها بعد خبركم",
  not_heard: "لم يصلنا خبر منكم",
  behind: "انتهت عندنا، وعندكم لم تنتهِ",
  each_side: "سجّلنا نتيجة غير التي سجّلتموها",
  on_hold: "مبلغها موقوف حتى يُحسم",
  decided: "حُسم مبلغها بيننا",
  part: "سُلّم قسم منها بمبلغ أقل",
  amount_changed: "تغيّر مبلغها بعد أن استلمتموها",
  other_amount: "قبضتم غير المبلغ المكتوب عليها",
  other_zone: "حُسبت بأجرة المركز بدل الأطراف أو بالعكس",
  price_changed: "حُسبت بسعر غير السعر يوم استلمتموها",
  other_fee: "أجرتها غير المتفق عليها",
};
export const whyDiffersToThem = (reason: ReconcileReason): string => REASONS_TO_THEM[reason];

export const whyDiffers = (reason: ReconcileReason): string => RECONCILE_REASONS[reason][0];

/** المطابقة نفسها بكلام من يقرؤها: موظفنا، أو الشركة من بوابتها. «عندنا» ذهب اكسبرس في الاثنين */
export interface ReconcileWords {
  /** أين الطرف الآخر */
  there: string;
  sources: Record<ReconcileSource, string>;
  covers: Record<ReconcileCovers, { label: string; about: string }>;
  outcomes: Record<ReconcileOutcome, string>;
  steps: Record<ReconcileStep, string>;
  why: (reason: ReconcileReason) => string;
}
export const OUR_WORDS: ReconcileWords = {
  there: "عندها",
  ...{ sources: RECONCILE_SOURCES, covers: RECONCILE_COVERS },
  ...{ outcomes: RECONCILE_OUTCOMES, steps: RECONCILE_STEPS, why: whyDiffers },
};
export const WORDS_TO_THEM: ReconcileWords = {
  there: "في كشفكم",
  sources: { file: "ملفكم", system: "نظامكم", sent: "أرسله نظامكم" },
  covers: {
    ended: RECONCILE_COVERS.ended,
    all: { label: "وما زال عندكم أيضاً", about: "ينكشف ما نظنه عندكم ولا تذكرونه" },
  },
  outcomes: { ...RECONCILE_OUTCOMES, missing_there: "ليست في كشفكم" },
  steps: {
    ...{ open: "لم تُراجع", asked: "ننتظر جوابكم", answered: "أجبتم" },
    ...{ ours: "الصحيح عندنا", theirs: "الصحيح عندكم" },
  },
  why: whyDiffersToThem,
};

/** ما نعرفه عن شحنة سلّمناها */
export interface OurSide {
  state: SideState;
  /** ما قبضته منها كما سجلنا. صفر لما لم يُسلَّم */
  cash: number;
  /** مبلغها الآن */
  expects: number;
  fee: number;
  /** انتهت بعد آخر يوم في الفترة، فكشفها كُتب قبله */
  endedLater: boolean;
  isSettled: boolean;
  isOnHold: boolean;
  isDecided: boolean;
  hasPart: boolean;
  isCorrected: boolean;
  isByStaff: boolean;
  amountChanged: boolean;
  newsRefused: boolean;
  saidReturned: boolean;
  /** أجور محافظتها الآن: المركز والأطراف */
  prices: readonly number[];
}
/** ما قالته الشركة. null لما لم تقله */
export interface TheirSide {
  /** الكلمة معروفة أو لا كلمة. unknown: كتبت ما لا نفهمه */
  state: SideState | "unknown" | null;
  cash: number | null;
  fee: number | null;
}
export interface FieldDifference {
  field: ReconcileField;
  reason: ReconcileReason;
}

/** كشف بلا عمود حالة هو كشف ما سلّمته */
const saidState = ({ state, cash }: TheirSide): TheirSide["state"] =>
  state ?? (cash ? "delivered" : null);

export function differencesIn(ours: OurSide, theirs: TheirSide): FieldDifference[] {
  const said = saidState(theirs);
  if (said === "unknown") return [{ field: "state", reason: "unknown_word" }];
  const isBehind = said === "open" && ours.endedLater;
  if (said !== null && said !== ours.state && !isBehind) {
    return [{ field: "state", reason: stateReason(ours, said) }];
  }
  const found: FieldDifference[] = [];
  const expected = ours.state === "delivered" ? ours.cash : ours.expects;
  const hasAmount = ours.state === "delivered" || ours.state === "open";
  if (hasAmount && !isBehind && theirs.cash !== null && theirs.cash !== expected) {
    found.push({ field: "amount", reason: amountReason(ours) });
  }
  const hasFee = ours.state === "delivered" || ours.state === "returned";
  if (hasFee && !isBehind && theirs.fee !== null && theirs.fee !== ours.fee) {
    found.push({ field: "fee", reason: feeReason(ours, theirs.fee) });
  }
  return found;
}

function stateReason(ours: OurSide, said: SideState): ReconcileReason {
  if (ours.isCorrected && said === "delivered") return "corrected";
  if (ours.state === "open") {
    if (said === "returned" && ours.saidReturned) return "not_scanned";
    return ours.newsRefused ? "refused_news" : "not_heard";
  }
  if (ours.isByStaff) return "by_staff";
  return said === "open" ? "behind" : "each_side";
}

function amountReason(ours: OurSide): ReconcileReason {
  if (ours.isOnHold) return "on_hold";
  if (ours.isDecided) return "decided";
  if (ours.hasPart) return "part";
  return ours.amountChanged ? "amount_changed" : "other_amount";
}

function feeReason({ fee, prices }: OurSide, said: number): ReconcileReason {
  if (!prices.includes(said)) return "other_fee";
  return prices.includes(fee) ? "other_zone" : "price_changed";
}

/** انتهت عندنا في الفترة، أو ما زالت بعهدتها، ولا يذكرها كشفها */
export function missingThereReason(
  ours: Pick<OurSide, "state" | "isSettled" | "isByStaff">,
  isEdgeDay: boolean,
): ReconcileReason {
  if (ours.state === "open") return "still_there";
  if (ours.isSettled) return "settled";
  if (ours.isByStaff) return "by_staff";
  return isEdgeDay ? "edge_day" : "not_listed";
}

/** أين الشحنة إذا لم تكن مما سلّمناه لهذه الشركة */
export interface Elsewhere {
  isTheirs: boolean;
  /** آخر سطر لها في قوائم هذه الشركة */
  here: "listed" | "removed" | null;
  isWithOther: boolean;
}
export function missingHereReason(found: Elsewhere | null): ReconcileReason {
  if (found === null) return "unknown_number";
  if (found.isTheirs) return "sent_to_us";
  if (found.here === "listed") return "not_given_yet";
  if (found.here === "removed") return "taken_back";
  return found.isWithOther ? "other_carrier" : "not_given";
}
