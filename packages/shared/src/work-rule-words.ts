/**
 * أرقام العمل كما يقرؤها من يغيّرها: كل رقم داخل جملة، وما يحدث بسببه، وما يجب أن يعرفه قبل تغيير خطر.
 * القيم نفسها وحدودها في work-rules.ts.
 */
import { type Counted, counted } from "./counting.ts";
import { formatClock, formatNumber } from "./format.ts";
import { ruleChoices, WORK_RULES, type WorkRule } from "./work-rules.ts";

type Reading = "money" | "percent" | "clock" | Counted;
interface RuleWords {
  /** مكان الرقم {n} */
  says: string;
  /** كيف يُقرأ. ما له كلمات يختارها يُقرأ بكلمته */
  as?: Reading;
  effect: string;
  /** يمس مالاً أو يلغي موافقة. يُسأل قبل حفظه */
  danger?: string;
}

const ONE_PERSON = "الرقم الأكبر يعني مبالغ أكبر تخرج بقرار شخص واحد.";

export const RULE_WORDS: Partial<Record<WorkRule, RuleWords>> = {
  opensAt: {
    says: "يبدأ دوام الفرع الساعة {n}",
    as: "clock",
    effect: "ما يصل قبلها يُحسب من أول الدوام، ومنها تبدأ مهل القضايا والتذاكر.",
  },
  closesAt: {
    says: "ينتهي دوام الفرع الساعة {n}",
    as: "clock",
    effect: "بعدها تقف مهل القضايا والتذاكر حتى الدوام التالي.",
  },
  postponeDays: {
    says: "تُؤجَّل الشحنة {n} على الأكثر",
    as: "day",
    effect: "بعدها لا يُقبل موعد جديد، ويسجل المندوب سبب عدم التسليم.",
  },
  maxVisits: {
    says: "يُزار الزبون {n}، ثم نسأل التاجر عن الرجوع",
    as: "visit",
    effect: "بعد آخر زيارة تصير مهمة متابعة: يؤكد التاجر الرجوع أو يطلب زيارة أخرى.",
  },
  keepDays: {
    says: "تبقى الشحنة مع المندوب {n}، بلا أيام العطل",
    as: "day",
    effect: "بعدها تعود إلى المخزن عند رجوعه، ولا تبيت معه.",
  },
  keepWarnDay: {
    says: "تُنبَّه المتابعة إذا بقيت مع المندوب {n}",
    as: "day",
    effect: "تظهر في مهام المتابعة وتنبيهات الفرع قبل أن تنتهي مدتها.",
  },
  keepCount: {
    says: "يبيت مع المندوب {n} على الأكثر",
    as: "shipment",
    effect: "ما زاد يعود إلى المخزن في رجوع المندوبين.",
  },
  keepTotal: {
    says: "قيمة ما يبيت مع المندوب {n} على الأكثر",
    as: "money",
    effect: "ما زاد عليها يعود إلى المخزن في رجوع المندوبين.",
    danger: "هذا أكثر ما يضيع إذا سُرقت سيارة المندوب ليلاً.",
  },
  keepValue: {
    says: "لا تبيت مع المندوب شحنة قيمتها فوق {n}",
    as: "money",
    effect: "تعود إلى المخزن كل ليلة، وتتصل المتابعة بزبونها قبل أن تخرج.",
    danger: "الرقم الأكبر يعني بضاعة أغلى تبيت خارج المخزن.",
  },
  proofFrom: {
    says: "فوق {n} لا تُسلَّم الشحنة إلا برمز الزبون أو صورة",
    as: "money",
    effect: "تحته يكفي أن يضغط المندوب «سُلّمت».",
    danger: "الرقم الأكبر يعني شحنات أكثر بلا دليل على تسليمها.",
  },
  codeFrom: {
    says: "فوق {n} لا تكفي الصورة، ويلزم رمز الزبون",
    as: "money",
    effect: "بلا رمز لا يُقبل التسليم من تطبيق المندوب.",
    danger: "الرقم الأكبر يعني بضاعة غالية تُسلَّم بصورة فقط.",
  },
  nearMeters: {
    says: "تسليم أبعد من {n} عن عنوان الزبون يُكتب أنه بعيد",
    as: "meter",
    effect: "ولا يُدفع للتاجر قبل نقده إلا إذا سُلّمت الشحنة أقرب من ذلك.",
  },
  approveFrom: {
    says: "فوق {n} لا نستلم الشحنة من التاجر بلا موافقة المدير",
    as: "money",
    effect: "يصوّر المندوب ما فيها ويختمها، ثم يوافق مدير الفرع.",
    danger: "الرقم الأكبر يعني بضاعة أغلى نستلمها ونضمنها بلا أن يراها المدير.",
  },
  courierLoad: {
    says: "يحمل المندوب {n} في اليوم",
    as: "shipment",
    effect: "التوزيع يقف عند هذا العدد، إلا مندوباً له حمولة خاصة به.",
  },
  idleHours: {
    says: "شحنة في المخزن بلا حركة {n} تُعد متأخرة",
    as: "hour",
    effect: "تظهر في تنبيهات الفرع.",
  },
  withCourierHours: {
    says: "شحنة مع المندوب منذ {n} تُعد متأخرة",
    as: "hour",
    effect: "تظهر في تنبيهات الفرع وبجانب اسم المندوب.",
  },
  acceptHours: {
    says: "إذا لم يوافق المندوب على قائمته خلال {n} يظهر تنبيه",
    as: "hour",
    effect: "يعرف المشرف أن المندوب لم يخرج بعد.",
  },
  lateTripHours: {
    says: "رحلة تأخرت عن موعدها {n} يظهر لها تنبيه",
    as: "hour",
    effect: "يراه الفرع الذي ينتظرها.",
  },
  openTripHours: {
    says: "رحلة وصلت ولم تُطابق شحناتها خلال {n} يظهر لها تنبيه",
    as: "hour",
    effect: "الناقص من الرحلة لا يُعرف قبل المطابقة.",
  },
  courierCommission: {
    says: "عمولة المندوب {n} عن كل تسليم",
    as: "money",
    effect: "لمن لم تُحدد له عمولة خاصة. تُحسب مع كل تسليم جديد، وما سُلّم قبلها لا يتغير.",
    danger: "يتغير ما يستحقه كل مندوب بلا أجر خاص، من التسليم القادم.",
  },
  courierCashLimit: {
    says: "لا يُوزَّع على المندوب ما يرفع نقده فوق {n}",
    as: "money",
    effect: "نقده الآن ومبالغ ما معه معاً. لا يستطيع أحد أن يعطي مندوباً حداً أعلى منه.",
    danger: "هذا أكثر نقد يكون بيد شخص واحد في الطريق.",
  },
  cashAnswerMinutes: {
    says: "ننتظر جواب المندوب عن فرق نقده {n}",
    as: "minute",
    effect: "بعدها ينهي المشرف الاستلام مع المحاسب بلا جوابه.",
  },
  waiveLimit: {
    says: "يعفي مدير الفرع من نقص حتى {n}",
    as: "money",
    effect: "ما فوقه يقرره الإقليم أو الإدارة.",
    danger: "النقص الذي يعفيه المدير تتحمله الشركة. والرقم الأكبر يعني مالاً أكثر بلا سؤال الإدارة.",
  },
  payoutLimit: {
    says: "دفعة التاجر حتى {n} تكفيها موافقة واحدة",
    as: "money",
    effect: "ما فوقها يوافق عليه شخصان.",
    danger: ONE_PERSON,
  },
  payoutMinimum: {
    says: "أقل دفعة لتاجر {n}",
    as: "money",
    effect: "رصيد أقل منها ينتظر حتى يزيد، إلا إذا ترك التاجر العمل معنا.",
  },
  operatingFloat: {
    says: "يبقى في الفرع {n} بعد التوريد",
    as: "money",
    effect: "يُطرح من المطلوب توريده، ويصرف منه الفرع.",
    danger: "يتغير مبلغ التوريد المطلوب من كل فرع من اليوم.",
  },
  branchCashLimit: {
    says: "إذا زاد نقد الفرع على {n} لزمه التوريد",
    as: "money",
    effect: "يظهر الفرع أول قائمة التوريد، وفي تنبيهات مديره.",
    danger: "هذا أكثر نقد يبيت في فرع واحد بلا تنبيه.",
  },
  transferHours: {
    says: "نقد خرج ولم يُستلم خلال {n} يظهر له تنبيه",
    as: "hour",
    effect: "للتوريد بين الفروع، ولدفعة تاجر خرجت مع من يسلّمها.",
  },
  expenseLimit: {
    says: "يوافق مدير الفرع على مصروف حتى {n}",
    as: "money",
    effect: "ما فوقه توافق عليه الإدارة.",
    danger: ONE_PERSON,
  },
  absenceHours: {
    says: "مندوب انقطع يُنهى حسابه إدارياً بعد {n}",
    as: "hour",
    effect: "قبلها ننتظر أن يعود ويُعدّ نقده أمامه.",
  },
  pickupPay: {
    says: "يأخذ المندوب {n} عن كل شحنة يستلمها من التاجر",
    as: "money",
    effect: "يُحسب من العدد الذي يؤكده التاجر، ويأخذه مع عمولته. من له أجر خاص يبقى أجره.",
    danger: "يُحسب لكل مندوب بلا أجر خاص، من الاستلام القادم.",
  },
  returnFee: {
    says: "يدفع التاجر {n} عن كل شحنة رجعت",
    as: "money",
    effect: "تُخصم من مستحقه حين يستلم الراجع، إلا إذا كان له اتفاق غيرها.",
    danger: "يُخصم من كل تاجر بلا اتفاق خاص، من الراجع القادم.",
  },
  earlyPayCeiling: {
    says: "أعلى سقف نقترحه للدفع عند التسليم {n}",
    as: "money",
    effect: "ما ندفعه لتاجر واحد قبل أن يصلنا نقد شحناته.",
    danger: "هذا مالنا عند التاجر إذا لم يصل نقد شحناته.",
  },
  earlyPayDays: {
    says: "لا نقترح الدفع عند التسليم لتاجر قبل {n} معنا",
    as: "day",
    effect: "قبلها يظهر أنه غير مناسب الآن، ومن يقرر يرى السبب.",
  },
  earlyPayDelivered: {
    says: "ولا قبل أن تُسلَّم له {n} في آخر 30 يوماً",
    as: "shipment",
    effect: "شرط ثانٍ للدفع عند التسليم.",
  },
  earlyPayReturnRate: {
    says: "ولا لتاجر يرجع له أكثر من {n} من شحناته",
    as: "percent",
    effect: "يُحسب من آخر 90 يوماً.",
  },
  earlyPayDebtDays: {
    says: "يتوقف الدفع عند التسليم إذا بقي على التاجر دين {n}",
    as: "day",
    effect: "يعود إلى الدفع المعتاد وحده، ويصله إشعار.",
  },
  earlyPayCancels: {
    says: "يتوقف الدفع عند التسليم إذا أُلغي تسليم مدفوع {n} في 30 يوماً",
    as: "time",
    effect: "الإلغاء الكثير يعني أن التسليم يُكتب قبل أن يحدث.",
  },
  earlyPayNotice: {
    says: "نخبر التاجر قبل {n} من إيقاف الدفع عند التسليم",
    as: "day",
    effect: "بلا أيام العطل. صفر يعني أنه يتوقف فوراً.",
  },
  advanceMaximum: {
    says: "أعلى سلفة نقترحها لتاجر {n}",
    as: "money",
    effect: "مهما كانت شحناته كثيرة.",
    danger: "هذا مال يخرج من الشركة قبل أن يعود من شحنات التاجر.",
  },
  advanceDelivered: {
    says: "سقف السلفة {n} مما سُلّم ولم يصل ماله",
    as: "percent",
    effect: "مضافاً إليه نصيب من الذي ما زال قيد التوصيل.",
  },
  advanceTransit: {
    says: "ومعه {n} مما هو قيد التوصيل",
    as: "percent",
    effect: "ينقص هذا النصيب إذا كثر راجع التاجر.",
  },
  advanceReturnRate: {
    says: "يبدأ خفض السقف إذا رجع أكثر من {n} من شحنات التاجر",
    as: "percent",
    effect: "كل واحد بالمئة فوقه يُنقص واحداً من نصيب ما هو قيد التوصيل.",
  },
  advanceTransitDays: {
    says: "شحنة لم تُسلَّم خلال {n} لا تُحسب في السقف",
    as: "day",
    effect: "التي طالت قد لا تُسلَّم، فلا نُسلّف عليها.",
  },
  advanceDaysWithUs: {
    says: "لا سلفة لتاجر قبل {n} معنا",
    as: "day",
    effect: "قبلها يظهر الشرط لمن يقرر أنه لم يتحقق.",
  },
  advanceHistory: {
    says: "ولا قبل أن تُسلَّم له {n} في 90 يوماً",
    as: "shipment",
    effect: "شرط ثانٍ للسلفة.",
  },
  advancePayDays: {
    says: "تُصرف السلفة خلال {n} من الموافقة، أو تُلغى",
    as: "day",
    effect: "بلا أيام العطل. السقف يتغير كل يوم، فلا تُصرف سلفة قديمة.",
  },
  advanceRepay: {
    says: "يُخصم {n} من كل مبلغ يصير جاهزاً حتى تُسدد السلفة",
    as: "percent",
    effect: "والباقي يُدفع للتاجر كالمعتاد.",
  },
  advanceMargin: {
    says: "إذا زاد الباقي على السقف بأكثر من {n} من السلفة خُصم كل شيء",
    as: "percent",
    effect: "رجعت شحنات التاجر فلم يعد ما بقي منها يكفي لتسديدها.",
  },
  advanceFullDays: {
    says: "بعد {n} يُخصم كل ما يصير جاهزاً",
    as: "day",
    effect: "ولا يُدفع للتاجر شيء حتى تنتهي السلفة.",
  },
  advanceCaseDays: {
    says: "سلفة لم تُسدد خلال {n} تُفتح لها قضية دين",
    as: "day",
    effect: "تقررها الإدارة.",
  },
  repeatedTickets: {
    says: "{n} بالسبب نفسه في أسبوع تفتح قضية",
    as: "ticket",
    effect: "المشكلة ليست في شحنة واحدة، فتُحل من أصلها.",
  },
  compensationBranch: {
    says: "يوافق مدير الفرع على تعويض حتى {n}",
    as: "money",
    effect: "ما فوقه للإقليم.",
    danger: ONE_PERSON,
  },
  compensationRegion: {
    says: "ويوافق مدير الإقليم على تعويض حتى {n}",
    as: "money",
    effect: "ما فوقه يوافق عليه شخصان من الإدارة.",
    danger: ONE_PERSON,
  },
  compensationMonth: {
    says: "إذا زادت تعويضات الفرع في الشهر على {n} قررتها الإدارة",
    as: "money",
    effect: "ولو كان كل تعويض منها صغيراً.",
    danger: "هذا أكثر ما يخرج من فرع واحد في الشهر بلا أن تعرف الإدارة.",
  },
  compensationDays: {
    says: "إذا لم يجب التاجر عن التعويض خلال {n} دخل مستحقه",
    as: "day",
    effect: "قبلها يستطيع أن يعترض على المبلغ.",
  },
  lossHours: {
    says: "تُعلن الشحنة ضائعة بعد بحث {n}",
    as: "hour",
    effect: "من فتح القضية، ثم يبدأ التعويض. والعطلة لا توقف العد.",
  },
  silentHours: {
    says: "شحنة بلا أي مسح {n} تُفتح لها قضية مفقودة",
    as: "hour",
    effect: "في المخزن أو في رحلة. ما مع المندوب يُعرف من رجوعه كل ليلة.",
  },
  lateReturnDays: {
    says: "راجع لم يصل تاجره خلال {n} تُفتح له قضية",
    as: "day",
    effect: "من يوم أكد التاجر الرجوع.",
  },
  goodsValue: {
    says: "قيمة البضاعة عند إضافة الشحنة: {n}",
    effect: "نعوّض التاجر بهذه القيمة إذا ضاعت.",
  },
  courierToStore: {
    says: "هاتف المندوب لنظام التاجر عندما يخرج بشحنته: {n}",
    effect: "يصل نظامَ من ربط متجره بنا وحده، فيخبر زبونه بمن سيتصل به.",
  },
  photoToStore: {
    says: "صورة التسليم لنظام التاجر: {n}",
    effect: "يفتحها من ربط متجره بنا إذا سأله زبونه أين طلبه.",
  },
  goodsPhoto: {
    says: "صورة البضاعة عند إضافة الشحنة: {n}",
    effect: "تفيد إذا اختلفنا مع التاجر على ما كان فيها.",
  },
  goodsFrom: {
    says: "«لازمة ضمن مبلغ» تبدأ من {n}",
    as: "money",
    effect: "لما اخترت له «لازمة ضمن مبلغ» من القيمة والصورة.",
  },
  goodsTo: {
    says: "وتنتهي عند {n}",
    as: "money",
    effect: "فوقه لا نسأل. اترك الرقم الكبير إذا لم ترد نهاية.",
  },
  messagesFrom: {
    says: "أول رسالة هاتف في اليوم الساعة {n}",
    as: "clock",
    effect: "ما يحدث قبلها ينتظرها، فلا يوقظ زبوناً.",
  },
  messagesUntil: {
    says: "وآخر رسالة الساعة {n}",
    as: "clock",
    effect: "ما يحدث بعدها ينتظر الصباح، إلا إذا مضى عليه وقت طويل فلا يُرسل.",
  },
  messagePrice: {
    says: "ثمن جزء الرسالة عند شركة الرسائل {n}",
    as: "money",
    effect: "لحساب الكلفة في سجل الرسائل وحده. صفر يعني أننا لا نعرضها.",
  },
  labelSecondPhone: {
    says: "هاتف الزبون الثاني على الملصق: {n}",
    effect: "يراه كل من يحمل الشحنة.",
  },
};

/** رقم أُضيف ولم تُكتب جملته بعد يظهر باسمه ووحدته. الاختبار يسمّيه حتى تُكتب */
export const ruleWords = (code: WorkRule): RuleWords =>
  RULE_WORDS[code] ?? {
    says: `${WORK_RULES[code].label}: {n} ${WORK_RULES[code].unit}`,
    effect: "",
  };

/** القيمة كما تُقرأ داخل الجملة: «5,000 د.ع»، «3 أيام»، «يومين» */
export function ruleValue(code: WorkRule, value: number): string {
  const chosen = ruleChoices(code)?.[value];
  if (chosen !== undefined) return chosen;
  const { as } = ruleWords(code);
  if (as === undefined) return formatNumber(value);
  if (as === "money") return `${formatNumber(value)} د.ع`;
  if (as === "percent") return `${value}%`;
  if (as === "clock") return formatClock(value);
  return counted(value, as, "object");
}

/** ما قبل الرقم وما بعده، فيُكتب الرقم زراً بينهما */
export function ruleSentence(code: WorkRule): [before: string, after: string] {
  const [before = "", after = ""] = ruleWords(code).says.split("{n}");
  return [before, after];
}
