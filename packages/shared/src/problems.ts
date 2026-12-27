/**
 * دليل المشاكل: لكل نوع قضية صاحب أول، ومهلة، وما نفعله فيها. رقم كل مشكلة في وثيقة المشاكل بجانبها.
 * نوع جديد سطر هنا وحده، فتعرفه القوائم والمهل والتصعيد والشاشات.
 */
import type { Permission } from "./access.ts";
import type { Allowance } from "./deadlines.ts";

export const PROBLEM_GROUPS = {
  pickup: "قبل الاستلام وعنده",
  warehouse: "في المخزن وبين الفروع",
  customer: "عند الزبون",
  money: "المال",
  after: "الراجع وما بعد التسليم",
  outside: "خارج الشحنة",
} as const;
export type ProblemGroup = keyof typeof PROBLEM_GROUPS;

/** أول من يعمل عليها، ومن يملك الصلاحية في فرعها يصلح أن يكون صاحبها */
export const DESKS = {
  follow_up: { label: "المتابعة", permission: "shipments.follow_up" },
  store: { label: "المخزن", permission: "shipments.store" },
  supervisor: { label: "المشرف", permission: "couriers.supervise" },
  cashier: { label: "المحاسب", permission: "cash.receive" },
  manager: { label: "مدير الفرع", permission: "cases.decide" },
  company: { label: "الإدارة العامة", permission: "cases.decide" },
} as const satisfies Record<string, { label: string; permission: Permission }>;
export type Desk = keyof typeof DESKS;

/** ما تُفتح بسببه، ويطلبه النموذج */
export type CaseSubject = "shipment" | "courier" | "merchant" | "none";

interface ProblemRule {
  label: string;
  group: ProblemGroup;
  desk: Desk;
  allowance: Allowance;
  about: CaseSubject;
  /** ما يُفعل ومن يدفع، كما يراه من يعمل عليها */
  guide: string;
  /** قد تنتهي بتعويض التاجر */
  compensates?: true;
  /** مبلغ تاجرها لا يدخل دفعة حتى تُحسم */
  holdsDue?: true;
  /** يفتحها تكرار التذاكر. لا يختارها أحد، ويغلقها من أصلح السبب */
  fromTickets?: true;
  /** تُفتح من عملها وحده: إقفال أو جرد أو بلاغ فقدان. لا يختارها أحد من القائمة */
  automatic?: true;
  /** ما دامت مفتوحة لا يُدفع لتاجرها قبل وصول نقده */
  stopsEarlyMoney?: true;
  /** لا يراها إلا الإدارة العامة والمدقق */
  isPrivate?: true;
}

/** «فوراً» في الدليل: ربع ساعة لأول إجراء */
const NOW = { clock: "work", minutes: 15 } as const;
const work = (hours: number) => ({ clock: "work", minutes: hours * 60 }) as const;
const plain = (hours: number) => ({ clock: "plain", hours }) as const;
const TODAY = { clock: "days", days: 0 } as const;

export const PROBLEMS = {
  incomplete_data: {
    label: "هاتف أو عنوان ناقص", // 1
    group: "pickup",
    desk: "follow_up",
    allowance: work(4),
    about: "shipment",
    guide: "يصححها التاجر. لا كلفة على أحد.",
  },
  duplicate_order: {
    label: "طلب مكرر", // 2
    group: "pickup",
    desk: "follow_up",
    allowance: work(2),
    about: "shipment",
    guide: "اسأل التاجر. يؤكدها أو يلغيها، ولا كلفة.",
  },
  pickup_missed: {
    label: "طلب استلام لم يُنفذ", // 3
    group: "pickup",
    desk: "store",
    allowance: plain(24),
    about: "merchant",
    guide: "اعتذر للتاجر وحدد موعداً جديداً. لا كلفة عليه.",
  },
  pickup_count: {
    label: "العدد يختلف عند الاستلام", // 4
    group: "pickup",
    desk: "supervisor",
    allowance: NOW,
    about: "merchant",
    guide: "الممسوح وحده دخل بعهدتنا، ويؤكد التاجر العدد. غيره يبقى مسؤوليته.",
  },
  weak_packing: {
    label: "تغليف ضعيف", // 5
    group: "pickup",
    desk: "supervisor",
    allowance: NOW,
    about: "shipment",
    guide: "يعيد التاجر التغليف أو يوافق على المسؤولية. بلا إقراره لا نستلمها.",
  },
  forbidden_item: {
    label: "مادة ممنوعة أو خطرة", // 6
    group: "pickup",
    desk: "manager",
    allowance: work(1),
    about: "shipment",
    guide: "لا تُنقل. أبلغ التاجر بالسبب، والخطر أو المخالف للقانون يذهب للإدارة فوراً.",
  },
  undeclared_size: {
    label: "حجم أو منطقة غير المعلن", // 7
    group: "pickup",
    desk: "store",
    allowance: TODAY,
    about: "shipment",
    guide: "يوافق التاجر على الفرق أو يسترجعها، قبل خروجها.",
  },
  missing: {
    label: "شحنة مفقودة", // 8 و14
    group: "warehouse",
    desk: "manager",
    allowance: { clock: "always", hours: 24 },
    about: "shipment",
    guide:
      "آخر من مسحها مسؤول عن البحث. تُغلق وحدها إذا مُسحت، وبعد خمسة أيام تُعلن مفقودة ويُطلب تعويضها.",
    compensates: true,
    automatic: true,
  },
  wrong_branch: {
    label: "شحنة زائدة أو لفرع آخر", // 9
    group: "warehouse",
    desk: "store",
    allowance: TODAY,
    about: "shipment",
    guide: "أعدها بأول رحلة. الكلفة على الشركة.",
  },
  broken_label: {
    label: "ملصق تالف أو مفقود", // 10
    group: "warehouse",
    desk: "store",
    allowance: work(2),
    about: "none",
    guide: "ابحث بالهاتف واطبع ملصقاً بالرقم نفسه. بلا هوية بعد 48 ساعة تُسأل الفروع.",
  },
  damaged: {
    label: "تلف في المخزن أو النقل", // 11
    group: "warehouse",
    desk: "manager",
    allowance: plain(24),
    about: "shipment",
    guide: "صوّرها من ثلاث جهات مع التغليف. الشركة تعوض، إلا إذا أقرّ التاجر بتغليف ضعيف كان السبب.",
    compensates: true,
  },
  opened_parcel: {
    label: "كيس أو طرد مفتوح", // 12
    group: "warehouse",
    desk: "manager",
    allowance: NOW,
    about: "shipment",
    guide: "طابق الختم، وصوّر وزِن. إذا ثبت نقص فهو نقص محتوى ويُعوّض.",
    compensates: true,
  },
  no_movement: {
    label: "شحنة بلا حركة", // 13
    group: "warehouse",
    desk: "store",
    allowance: plain(24),
    about: "shipment",
    guide: "أخبر التاجر بالسبب والموعد الجديد. الشركة تتحمل إذا فسدت البضاعة بتأخيرنا.",
    compensates: true,
  },
  accident: {
    label: "حادث أو سرقة أو حريق", // 15
    group: "warehouse",
    desk: "company",
    allowance: { clock: "always", hours: 1 },
    about: "none",
    guide:
      "الناس أولاً، ثم محضر رسمي وقائمة العهدة. الإدارة تقرر لكل الشحنات دفعة واحدة، ولا ينتظر التاجر التحقيق.",
    compensates: true,
  },
  opened_against_rule: {
    label: "فُتح الطرد خلافاً لقاعدة التاجر", // 19
    group: "customer",
    desk: "supervisor",
    allowance: NOW,
    about: "shipment",
    guide: "التاجر يحدد هل يُفتح. اسمع المندوب والزبون، والمخالفة على من خالف.",
  },
  damaged_at_door: {
    label: "وصلت تالفة أو ناقصة", // 20
    group: "customer",
    desk: "follow_up",
    allowance: work(2),
    about: "shipment",
    guide: "الزبون لا يدفع. تالفة بعهدتنا على الشركة، وإلا فعلى التاجر.",
    compensates: true,
  },
  wrong_content: {
    label: "المحتوى غير المطلوب", // 21
    group: "customer",
    desk: "follow_up",
    allowance: TODAY,
    about: "shipment",
    guide: "قارن المحتوى بصورة الاستلام. خطأ التاجر عليه، وما تبدّل عندنا على الشركة.",
    compensates: true,
  },
  denied_delivery: {
    label: "«مسلّمة» والزبون ينكر", // 22
    group: "customer",
    desk: "follow_up",
    allowance: plain(24),
    about: "shipment",
    guide:
      "راجع الموقع والرمز والصورة والاتصال. مبلغها موقوف حتى القرار. بلا إثبات كافٍ يُلغى التسليم ويُعوّض التاجر.",
    compensates: true,
    holdsDue: true,
  },
  wrong_person: {
    label: "سُلّمت لشخص خطأ", // 23
    group: "customer",
    desk: "manager",
    allowance: plain(48),
    about: "shipment",
    guide: "حاول استرجاعها ضمن المهلة. إذا رجعت يُلغى تسليمها ويعود نقد من دفع، وإلا يُعوّض التاجر.",
    compensates: true,
    holdsDue: true,
  },
  carrier_partial: {
    label: "شركة سلّمت قسماً ورفض التاجر مبلغه",
    group: "customer",
    desk: "company",
    allowance: plain(24),
    about: "shipment",
    guide:
      "سلّمت بلا موافقة التاجر، فلا يتحمل الفرق. اسمع الشركة، ثم قرر من يدفعه. وإذا وافق التاجر على الأقل، يُسجل «سُلّم قسم منها» وتُغلق وحدها.",
    automatic: true,
  },
  goods_not_back: {
    label: "بضاعة للشركة لم تصل المخزن",
    group: "after",
    desk: "company",
    allowance: plain(24),
    about: "shipment",
    guide:
      "دفعنا ثمنها وكان يجب أن تصل خلال سبعة أيام. اسأل من هي عنده، ثم قرر من صفحة «بضاعة الشركة»: تُستلم، أو تُحسب على شركة التوصيل، أو تُنهى.",
    automatic: true,
  },
  false_failure: {
    label: "تعثر كاذب من المندوب", // 24
    group: "customer",
    desk: "supervisor",
    allowance: TODAY,
    about: "shipment",
    guide: "أعد المحاولة بأولوية. ثلاث حالات في الشهر تذهب إلى المدير.",
  },
  courier_in_danger: {
    label: "تهديد أو سرقة المندوب", // 25
    group: "customer",
    desk: "manager",
    allowance: { clock: "always", hours: 0.25 },
    about: "courier",
    guide: "سلامة المندوب أولاً، ثم بلاغ رسمي. الشركة تتحمل حتى نتيجة التحقيق.",
    compensates: true,
  },
  vehicle_broken: {
    label: "مركبة المندوب تعطلت",
    group: "customer",
    desk: "supervisor",
    allowance: NOW,
    about: "courier",
    guide:
      "أرسل مندوباً آخر يمسح شحناته واحدة واحدة. تبقى بعهدة الأول حتى تُمسح، والنقد يسلّمه بنفسه.",
  },
  courier_absent: {
    label: "مندوب انقطع", // 26
    group: "customer",
    desk: "manager",
    allowance: work(2),
    about: "courier",
    guide: "أوقف حسابه واطلبه. بعد 24 ساعة يُقفل حسابه إدارياً، ولا ينتظره التجار.",
    automatic: true,
  },
  cash_lost: {
    label: "مندوب فقد نقداً",
    group: "money",
    desk: "manager",
    allowance: work(1),
    about: "courier",
    guide:
      "اسمعه وابحث في آخر مكان. الناقص يُعرف عند عدّ نقده، فتنتقل إلى قضية نقص، أو تُغلق إذا وُجد.",
    automatic: true,
  },
  cash_shortage: {
    label: "نقص في النقد", // 27 و29 و30 و31
    group: "money",
    desk: "manager",
    allowance: { clock: "days", days: 3 },
    about: "courier",
    guide: "حق التاجر كامل. القرار خلال ثلاثة أيام عمل، وللموظف أن يعترض مرة واحدة.",
    automatic: true,
  },
  cash_surplus: {
    label: "زيادة في النقد", // 28
    group: "money",
    desk: "follow_up",
    allowance: plain(24),
    about: "courier",
    guide: "أمانة حتى يُعرف صاحبها. يوافق المدير على إعادتها ويصرفها غيره.",
    automatic: true,
  },
  overcharged: {
    label: "زبون دفع أكثر من المبلغ", // 28
    group: "money",
    desk: "follow_up",
    allowance: plain(24),
    about: "shipment",
    guide: "المبلغ في صفحة التتبع هو الحكم. اسأل المندوب، ويُعاد الفرق للزبون. التكرار قضية احتيال.",
  },
  wrong_payout: {
    label: "دفعة مكررة أو لتاجر خطأ", // 32
    group: "money",
    desk: "cashier",
    allowance: plain(24),
    about: "merchant",
    guide: "صاحب الحق يُدفع له فوراً، ويُسترد من الآخر. المكررة تُخصم من مستحقاته القادمة.",
  },
  statement_dispute: {
    label: "اعتراض على كشف", // 34
    group: "money",
    desk: "cashier",
    allowance: plain(48),
    about: "merchant",
    guide: "السطر المعترض عليه وحده يتوقف. يقرر من لم يعدّ الكشف.",
  },
  wrong_fee: {
    label: "أجرة أو سعر خطأ", // 35
    group: "money",
    desk: "cashier",
    allowance: plain(48),
    about: "shipment",
    guide: "السعر المثبت يوم الإنشاء هو الحكم. خطؤنا يُعاد كاملاً، ولا نزيد أجرة شحنة سُلّمت.",
    compensates: true,
  },
  late_return: {
    label: "راجع متأخر", // 36
    group: "after",
    desk: "store",
    allowance: plain(48),
    about: "shipment",
    guide: "أخبر التاجر أين هو ومتى يصل. إذا لم يُعثر عليه خلال خمسة أيام فهو ضياع.",
    compensates: true,
  },
  return_damaged: {
    label: "راجع ناقص أو تالف أو مستبدل", // 37
    group: "after",
    desk: "manager",
    allowance: plain(48),
    about: "shipment",
    guide: "قارن صورة الاستلام الأول بالراجع. الشركة تعوض إذا لم تثبت أنه خرج بهذه الحالة.",
    compensates: true,
  },
  returns_refused: {
    label: "التاجر لا يستلم رواجعه", // 38
    group: "after",
    desk: "follow_up",
    allowance: { clock: "days", days: 14 },
    about: "merchant",
    guide: "نبّهه وحدد موعداً أخيراً. تُخزن في مكان مستقل، ولا تُباع ولا تُتلف.",
  },
  found_after_payment: {
    label: "وُجدت بعد التعويض", // 39
    group: "after",
    desk: "manager",
    allowance: plain(24),
    about: "shipment",
    guide: "يختار التاجر خلال ثلاثة أيام: يسترجعها ويعيد التعويض، أو يحتفظ به وتصير لنا.",
    automatic: true,
  },
  return_request: {
    label: "زبون يريد إرجاعها بعد التسليم", // 40
    group: "after",
    desk: "follow_up",
    allowance: plain(48),
    about: "shipment",
    guide: "القرار للتاجر. إذا وافق تُنشأ شحنة إرجاع جديدة بأجرتها.",
  },
  complaint: {
    label: "شكوى على مندوب أو موظف",
    group: "outside",
    desk: "manager",
    allowance: plain(24),
    about: "courier",
    guide:
      "اسمع الطرفين خلال يوم. الجسيمة توقفه عن العمل الميداني حتى القرار. لا يراها المشتكى عليه.",
  },
  injury: {
    label: "إصابة مندوب أو حادث طريق",
    group: "outside",
    desk: "company",
    allowance: { clock: "always", hours: 0.25 },
    about: "courier",
    guide: "الإسعاف أولاً، ثم نقل شحناته بمسح مشترك، ثم محضر وملف إصابة عمل.",
  },
  account_breach: {
    label: "تسريب بيانات أو حساب مخترق",
    group: "outside",
    desk: "company",
    allowance: { clock: "always", hours: 0.25 },
    about: "none",
    guide: "أوقف الدخول فوراً، وجمّد تغيير جهة الدفع، وافحص السجل، ثم أبلغ المتأثرين.",
    isPrivate: true,
  },
  road_closed: {
    label: "إغلاق فرع أو طريق",
    group: "outside",
    desk: "company",
    allowance: { clock: "always", hours: 1 },
    about: "none",
    guide: "تُجمّد المواعيد، ويصل كل تاجر إشعار واحد، وتُحوّل الشحنات إلى فرع بديل.",
  },
  merchant_fraud: {
    label: "احتيال من تاجر",
    group: "money",
    desk: "company",
    allowance: plain(24),
    about: "merchant",
    guide:
      "اجمع الدليل واسمعه قبل أي قرار، ولا تكتب له اتهاماً. ما دامت مفتوحة لا سلفة له ولا دفع قبل وصول نقده.",
    stopsEarlyMoney: true,
    isPrivate: true,
  },
  merchant_debt: {
    label: "سلفة طال تسديدها",
    group: "money",
    desk: "company",
    allowance: plain(24),
    about: "merchant",
    guide: "اطلب من التاجر أن يسدد الباقي مباشرة. تُغلق وحدها إذا سدده، والشطب قرار الإدارة العامة.",
    automatic: true,
  },
  moved_delivered: {
    label: "الملف القديم يقول سُلّمت، وهي عندنا",
    group: "outside",
    desk: "company",
    allowance: plain(24),
    about: "merchant",
    guide:
      "سطرها في رصيد التاجر متوقف. اسأل أولاً أين نقدها، ثم قرر: سُلّمت فعلاً، أو لم تُسلّم وتدخل المخزن.",
    automatic: true,
  },
  moved_paid: {
    label: "شحنة منقولة قد يكون ثمنها دُفع من قبل",
    group: "outside",
    desk: "company",
    allowance: plain(24),
    about: "shipment",
    guide: "ابحث في أوراق النظام القديم. إذا دُفع ثمنها يوقّع التاجر خصمه، وإلا يُدفع له كالمعتاد.",
    holdsDue: true,
    automatic: true,
  },
  opening_objection: {
    label: "اعتراض تاجر على رصيده القديم",
    group: "outside",
    desk: "company",
    allowance: { clock: "days", days: 5 },
    about: "merchant",
    guide:
      "ما نعترف به يُدفع له الآن، والخلاف وحده هنا. اجمع الوثائق من الفرع. إذا لا وثيقة عند الطرفين فالشك لصالح التاجر.",
    automatic: true,
  },
  old_debt: {
    label: "دين موظف من النظام القديم",
    group: "outside",
    desk: "company",
    allowance: plain(24),
    about: "none",
    guide: "وقّع الموظف ورقته ليلة النقل، ويسدده بأقساطه.",
    automatic: true,
  },
  secret_report: {
    label: "بلاغ سري",
    group: "outside",
    desk: "company",
    allowance: plain(24),
    about: "none",
    guide: "سرقة أو ضغط على موظف. لا يراه إلا الإدارة العامة والمدقق.",
    isPrivate: true,
  },
  repeated_tickets: {
    label: "سبب يتكرر في تذاكر الدعم",
    group: "outside",
    desk: "manager",
    allowance: { clock: "days", days: 3 },
    about: "none",
    guide: "اقرأ التذاكر، وأصلح ما يسببها، ثم اكتب ما غيّرته.",
    fromTickets: true,
  },
  other: {
    label: "مشكلة أخرى",
    group: "outside",
    desk: "follow_up",
    allowance: plain(24),
    about: "none",
    guide: "اكتب ما حدث وما المطلوب. تمشي في المسار نفسه.",
    compensates: true,
  },
} as const satisfies Record<string, ProblemRule>;

export type CaseKind = keyof typeof PROBLEMS;
export const CASE_KINDS = Object.keys(PROBLEMS) as [CaseKind, ...CaseKind[]];
export const problemOf = (kind: CaseKind): ProblemRule => PROBLEMS[kind];
export const CASE_KIND_LABELS = Object.fromEntries(
  CASE_KINDS.map((kind) => [kind, PROBLEMS[kind].label]),
) as Record<CaseKind, string>;
/** ما يفتحه الموظف بيده */
export const REPORTABLE_KINDS = CASE_KINDS.filter(
  (kind) => !problemOf(kind).automatic && !problemOf(kind).fromTickets,
);
