/**
 * أول يوم لكل عمل: ستة أسطر على الأكثر، بترتيب يومه. يُفتح من رئيسيته، ومعه رابط كل شاشة يذكرها.
 * دور جديد في default-roles.ts يعني فقرة هنا، ويفحصها e2e/people/first-day.spec.ts.
 */
import type { CarrierUserJob, Me, MemberJob, Permission } from "@dahab/shared";

export interface DayStep {
  text: string;
  /** شاشة هذا السطر. بلا رابط: في الشاشة التي أمامه */
  href?: string;
  destination?: string | undefined;
  /** بعض الشاشات متاحة للقراءة، لكن مهمة الدليل تحتاج صلاحية التنفيذ أيضاً. */
  requires?: Permission;
}
export type FirstDay = readonly DayStep[];

/** بمفتاح الدور. المندوب يقرأ دليله في تطبيقه */
export const STAFF_FIRST_DAY: Partial<Record<string, FirstDay>> = {
  hq_admin: [
    { text: "ابدأ من هنا كل صباح. أول سطر تحت «تحتاج قرارك» هو الأهم، وزره يفتح مكان حله." },
    { requires: "users.write", text: "أضف من سيعمل على النظام، واختر دوره وفرعه.", href: "/users" },
    { text: "راجع الأسعار قبل أول شحنة حقيقية.", href: "/settings/prices" },
    {
      requires: "payouts.approve_large",
      text: "افتح الدفعات الكبيرة التي تنتظر موافقتك.",
      href: "/payouts",
    },
    { text: "اعرف أي فرع لم ينهِ يوم أمس، واتصل بمديره.", href: "/branch-days" },
    { text: "في آخر اليوم اقرأ أين مال الشركة ولمن هو.", href: "/reports/position" },
  ],
  region_manager: [
    { text: "ابدأ من هنا: فروع إقليمك، وما ينتظر قرارك منها أولاً." },
    { text: "اعرف أي فرع لم ينهِ يوم أمس، واتصل بمديره.", href: "/branch-days" },
    {
      requires: "payouts.approve_large",
      text: "وافق على الدفعات الكبيرة بعد أن يوافق مدير الفرع.",
      href: "/payouts",
    },
    { text: "افتح ما لم يتحرك منذ أيام، وعند أي فرع.", href: "/reports/stuck" },
    { requires: "users.write", text: "غاب موظف؟ أرسل من يغطي مكانه مدة.", href: "/users/covers" },
    { text: "راجع نقد كل فرع، وما لم يورَّد منه.", href: "/money" },
  ],
  branch_manager: [
    {
      text: "فرع جديد؟ أكمل «ابدأ فرعك» هنا أولاً، وزر كل سطر يفتح مكانه. وبعده ما يحتاج متابعتك اليوم.",
    },
    { requires: "users.write", text: "أضف موظفيك ومندوبيك، ولكل واحد دوره.", href: "/users" },
    {
      requires: "couriers.supervise",
      text: "اختر أي مندوب يأخذ كل منطقة. ابدأ بالمناطق التي فيها شحنات تنتظر ولا مندوب لها.",
      href: "/dispatch/areas",
    },
    {
      requires: "payouts.approve",
      text: "وافق على دفعات التجار التي أعدها المحاسب.",
      href: "/payouts",
    },
    { text: "افتح القضايا التي تأخر حلها.", href: "/cases" },
    {
      requires: "cash.approve",
      text: "في آخر اليوم أنهِ يوم الفرع بعد أن يُعدّ الصندوق.",
      href: "/branch-days",
    },
  ],
  supervisor: [
    {
      requires: "couriers.supervise",
      text: "وزّع شحنات اليوم على المندوبين. زر واحد يعطي كل منطقة لمن يعرفها.",
      href: "/dispatch",
    },
    { requires: "couriers.supervise", text: "اختر من يجلب الشحنات من كل تاجر.", href: "/pickups" },
    { text: "تأكد أن المخزن سلّم كل مندوب قائمته.", href: "/store" },
    { requires: "cases.work", text: "افتح مشاكل اليوم وحلّ ما تستطيع منها.", href: "/cases" },
    {
      requires: "couriers.witness",
      text: "عندما يرجع المندوب اعرف مكان كل شحنة بقيت معه.",
      href: "/closing",
    },
    { text: "تابع الراجع حتى يصل إلى تاجره.", href: "/returns" },
  ],
  operations: [
    { requires: "shipments.store", text: "هذه قائمة عملك بترتيبها. افتح أول سطر وامسح." },
    {
      requires: "shipments.store",
      text: "أدخل ما وصل من التجار والفروع. ما يرفضه المسح ضعه جانباً واسأل المشرف.",
    },
    {
      requires: "shipments.store",
      text: "عند انقطاع الاتصال انتظر إرسال المسحات المعلّقة قبل إغلاق الصفحة.",
    },
    { requires: "shipments.store", text: "حمّل رحلات الفروع قبل موعدها.", href: "/trips" },
    {
      requires: "couriers.witness",
      text: "عندما يرجع المندوب امسح كل ما بقي معه.",
      href: "/closing",
    },
    { requires: "shipments.store", text: "جهّز الراجع لتجاره.", href: "/returns" },
  ],
  accountant: [
    {
      requires: "cash.receive",
      text: "عدّ نقد كل مندوب بالفئات وثبّت العدّ قبل مقارنة المبلغ بالمطلوب.",
      href: "/cash",
    },
    {
      requires: "payouts.prepare",
      text: "أعدّ دفعات التجار، وسلّم ما وافق عليه المدير.",
      href: "/payouts",
    },
    { requires: "cash.receive", text: "سجّل كل مصروف في وقته، ومعه وصله.", href: "/expenses" },
    { requires: "cash.receive", text: "عدّ الصندوق قبل آخر اليوم.", href: "/box" },
    {
      requires: "cash.receive",
      text: "أرسل النقد الزائد إلى الإدارة في ظرف مختوم.",
      href: "/remit",
    },
    { text: "بعد هذا كله ينتهي يوم الفرع.", href: "/branch-days" },
  ],
  general_accountant: [
    { text: "ابدأ من هنا: أرقام الشركة، وما في الطريق إليك من نقد." },
    { requires: "cash.receive", text: "عدّ كل ظرف يصل من فرع، واكتب ما عددت.", href: "/remit" },
    { text: "اقرأ أين مال الشركة ولمن هو.", href: "/reports/position" },
    { text: "اقرأ نتيجة فحص الليل. إذا وجد خطأ أوقف الدفع وأخبر الإدارة.", href: "/ledger-checks" },
    { text: "قارن ربح كل فرع ومصروفاته.", href: "/reports/profits" },
    { text: "تابع الرسوم الرسمية قبل موعدها.", href: "/official-fees" },
  ],
  support: [
    {
      requires: "shipments.follow_up",
      text: "اتصل بالطرف الظاهر في المهمة وسجّل جوابه مرة واحدة. إذا حُفظ وتعذّر فتح التالية، أعد طلب المهمة فقط.",
    },
    { requires: "shipments.follow_up", text: "لم يرد؟ اضغط «لم يرد»، ويرجع إليك في وقته." },
    { requires: "tickets.work", text: "رد على تجار ينتظرون جواباً.", href: "/support" },
    { text: "تابع ما طُلب تغييره حتى يُنفَّذ.", href: "/changes" },
    { requires: "cases.work", text: "ما لا يحله الاتصال افتح له قضية.", href: "/cases" },
    { text: "راجع اتصالاتك في آخر اليوم.", href: "/reports/calls" },
  ],
  data_entry: [
    {
      requires: "shipments.write",
      text: "ثبّت التاجر والمحافظة. اضغط Enter للانتقال بين الحقول والحفظ عند آخر حقل.",
    },
    { requires: "shipments.write", text: "اقرأ المبلغ من الوصل كما هو، مع الأجرة." },
    {
      requires: "shipments.write",
      text: "عند التاجر ملف Excel؟ ارفعه بدل الكتابة.",
      href: "/shipments/files",
    },
    {
      requires: "shipments.write",
      text: "راجع ما كتبته اليوم، وصحّح الخطأ قبل أن تخرج الشحنة.",
      href: "/shipments",
    },
    { text: "لم تجد التاجر؟ ابحث عنه بهاتفه، ثم اطلب إضافته من مدير الفرع.", href: "/merchants" },
  ],
  auditor: [
    { text: "ابدأ بما تأخر حلّه ضمن نطاقك ثم راجع السجل لمعرفة القرار وصاحبه." },
    { text: "اقرأ من غيّر ماذا ومتى.", href: "/settings/audit" },
    { text: "تتبع النقد: عند من هو الآن، ومنذ متى.", href: "/money" },
    { text: "قارن ما عُدّ في كل فرع بما كان يجب أن يكون.", href: "/branch-days" },
    { text: "افتح القضايا ومن قرر فيها.", href: "/cases" },
    { text: "كل ملف يُنزَّل يُكتب باسم من نزّله، وأنت منهم.", href: "/settings/downloads" },
  ],
  executive: [
    { text: "ابدأ من هنا: أرقام اليوم وأفضل الفروع وأضعفها." },
    { text: "انظر أين تتكدس الشحنات، وعلى من الدور.", href: "/reports/map" },
    { text: "كل سؤال له تقرير باسمه.", href: "/reports" },
    { text: "ابحث عن أي شحنة بجملة، مثل «راجعة البصرة منذ 3 أيام».", href: "/shipments" },
    { text: "لا زر عندك يغيّر شيئاً. ما تريد تغييره اطلبه من مدير الفرع." },
  ],
};

/** للأدوار المخصصة، وللدور الذي تغيّرت صلاحياته عن الإعداد الأول. */
const COMMON_TASKS: FirstDay = [
  {
    href: "/follow-ups/task",
    requires: "shipments.follow_up",
    text: "خذ مهمة المتابعة وسجّل جواب الطرف المطلوب.",
  },
  { href: "/store", requires: "shipments.store", text: "راجع الوارد والخارج قبل بدء المسح." },
  { href: "/cash", requires: "cash.receive", text: "عدّ النقد بالفئات قبل تثبيت الاستلام." },
  {
    href: "/shipments/entry",
    requires: "shipments.write",
    text: "طابق بيانات الوصل مع بيانات الزبون قبل الحفظ.",
  },
  {
    href: "/dispatch/areas",
    requires: "couriers.supervise",
    text: "راجع المناطق التي تنتظر شحناتها مندوباً.",
  },
  { href: "/support", requires: "tickets.work", text: "ابدأ بتذاكر الدعم التي تنتظر جوابك." },
  { href: "/users", text: "راجع أسماء الموظفين وأدوارهم ضمن نطاقك." },
  { href: "/shipments", text: "ابحث برقم الوصل وافتح سجل الشحنة لمعرفة آخر إجراء." },
  { href: "/cases", text: "راجع القضايا المفتوحة وما تجاوز مهلته." },
  { href: "/reports", text: "اختر التقرير وحدد فترة العمل قبل قراءة الأرقام." },
];

export function staffFirstDay(
  me: Me["user"],
  available: ReadonlySet<string>,
  covering: boolean,
): FirstDay {
  const guide = Object.hasOwn(STAFF_FIRST_DAY, me.role) ? STAFF_FIRST_DAY[me.role] : undefined;
  const allowed = ({ href, requires }: DayStep) =>
    (!href || available.has(href)) &&
    (!requires || me.permissions.includes(requires)) &&
    !(covering && href === "/users/covers");
  const steps = (guide ?? []).filter(allowed);
  if (steps.length < 3) {
    for (const step of COMMON_TASKS) {
      if (steps.length >= 5) break;
      if (allowed(step) && !steps.some((other) => other.href === step.href)) steps.push(step);
    }
  }
  if (!steps.length)
    steps.push({
      text: "تأكّد من اسم حسابك ومكان عملك أعلى القائمة. افتح «شرح الشاشة» لمعرفة ما تعرضه.",
    });
  return steps;
}

/** بعمله عند التاجر. الشريك يقرأ دليله مكان دليل صاحب الحساب */
export const MEMBER_FIRST_DAY: Record<MemberJob | "partner", FirstDay> = {
  owner: [
    { text: "اكتب أول طلب: هاتف الزبون ومنطقته وكم يدفع.", href: "/orders/new" },
    { text: "اطبع ملصقه وألصقه على الطرد.", href: "/orders" },
    { text: "اطلب المندوب، وعدّ معه ما أخذه.", href: "/handover" },
    { text: "ما ينتظر جوابك يظهر هنا في الرئيسية أولاً." },
    { text: "عندما يصل طلبك اسحب مالك من هنا.", href: "/money" },
    { text: "أضف من يعمل معك، ولكل واحد عمله.", href: "/team" },
  ],
  store_manager: [
    { text: "ابدأ من هنا: طلبات متجرك، وما ينتظر منك جواباً." },
    { text: "اكتب طلبات اليوم.", href: "/orders/new" },
    { text: "اطلب المندوب، وعدّ معه ما أخذه.", href: "/handover" },
    { text: "تابع ما تأخر أو تعذر تسليمه.", href: "/orders" },
    { text: "استلم الراجع وعدّه.", href: "/returns" },
    { text: "عندك سؤال؟ اكتب لنا.", href: "/help" },
  ],
  order_entry: [
    { text: "اكتب الطلب: الهاتف أولاً، ثم المنطقة وكم يدفع الزبون.", href: "/orders/new" },
    { text: "عندك طلبات كثيرة في Excel؟ ارفعها مرة واحدة.", href: "/uploads" },
    { text: "أخطأت؟ عدّل الطلب ما دام عندك.", href: "/orders" },
    { text: "زبون يسأل عن طلبه: اكتب هاتفه وتقرأ أين هو.", href: "/orders" },
  ],
  packing: [
    { text: "اطبع ملصقات طلبات اليوم وألصقها.", href: "/orders" },
    { text: "اطلب المندوب إذا كانت الطلبات جاهزة.", href: "/handover" },
    { text: "عدّ مع المندوب ما أخذه، ووافق على العدد نفسه.", href: "/handover" },
    { text: "استلم الراجع، وعدّه قبل أن يذهب المندوب.", href: "/returns" },
  ],
  customer_service: [
    { text: "زبون يسأل عن طلبه: اكتب هاتفه وتقرأ أين هو.", href: "/orders" },
    { text: "يريد موعداً أو عنواناً آخر: افتح الطلب وغيّره." },
    { text: "ما ينتظر جواباً يظهر هنا في الرئيسية أولاً." },
    { text: "لم تجد حلاً؟ اكتب لنا من المساعدة.", href: "/help" },
  ],
  accountant: [
    { text: "اقرأ كم لكم عندنا، وكم جاهز للسحب.", href: "/money" },
    { text: "افتح كل كشف وقارنه بما وصلكم." },
    { text: "سطر لا توافق عليه؟ اعترض عليه من الكشف نفسه." },
    { text: "راجع أجرة كل محافظة.", href: "/prices" },
    { text: "نزّل الكشف في Excel لدفاترك." },
  ],
  viewer: [
    { text: "ترى طلبات متجرك ولا تغيّر شيئاً." },
    { text: "ابحث عن طلب باسم الزبون أو هاتفه.", href: "/orders" },
    { text: "اقرأ كم وصل من كل 100 طلب.", href: "/report" },
  ],
  partner: [
    { text: "أضف تجارك، وكل واحد باسمه وهاتفه.", href: "/partner" },
    { text: "اكتب طلباتهم أو ارفعها من ملف.", href: "/orders/new" },
    { text: "تابع طلبات كل تاجر من صفحته.", href: "/partner" },
    { text: "اقرأ ما لك من عمولة، وما لتجارك.", href: "/money" },
    { text: "عندك موقع؟ اربطه بنا.", href: "/link" },
  ],
};

export const CARRIER_FIRST_DAY: Record<CarrierUserJob, FirstDay> = {
  manager: [
    { text: "أضيفوا من يعمل عندكم، ولكل واحد رقمه.", href: "/users" },
    { text: "أكدوا استلام ما وصلكم منا.", href: "/receive" },
    { text: "بعد كل توصيل اضغطوا ما حدث للشحنة.", href: "/shipments" },
    { text: "اقرؤوا ما قبضتم وأجرتكم منه.", href: "/account" },
    { text: "قارنوا حسابكم بحسابنا قبل كل تسوية.", href: "/reconciliation" },
  ],
  worker: [
    { text: "أكد استلام ما وصلكم منا.", href: "/receive" },
    { text: "بعد كل توصيل اضغط ما حدث للشحنة.", href: "/shipments" },
    { text: "تعذر التسليم؟ اختر السبب. نعرفه في اللحظة نفسها." },
    { text: "ما لن يُسلَّم سجّله راجعاً، ثم أعده إلينا." },
  ],
};
