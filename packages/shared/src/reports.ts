/** التقارير: السؤال الذي يجيب عنه كل واحد، ولمن، ومن أي تاريخ تُعدّ أرقامه */
import type { Permission } from "./access.ts";
import { dayOfText } from "./day-text.ts";
import { formatDate } from "./format.ts";
import { OUTCOME_CODES, type Outcome } from "./shipment-outcomes.ts";

/** أسئلة القسم بترتيبها، وتحت كل سؤال تقاريره */
export const REPORT_GROUPS = {
  now: "كيف يمشي العمل الآن؟",
  happened: "ماذا حدث في هذه الأيام؟",
  people: "كيف يعمل من معنا؟",
  money: "كم ربحنا، وأين المال؟",
} as const;
export type ReportGroup = keyof typeof REPORT_GROUPS;

interface Report {
  /** اسمه في القائمة وعنوان شاشته وملفه */
  label: string;
  about: string;
  group: ReportGroup;
  /** تكفي واحدة منها */
  permissions: readonly [Permission, ...Permission[]];
  /** على الشركة كلها، فلا يراه من نطاقه أضيق */
  isCompanyWide?: true;
}
/** تقرير جديد يعني سطراً هنا، وشاشته في ‎/reports/<اسمه> */
const ALL = {
  map: {
    label: "خريطة العمل",
    about: "كل الشحنات الآن في مراحلها، وأين تتكدس، وعلى من الدور. تتحدث وحدها",
    group: "now",
    permissions: ["shipments.read"],
  },
  stages: {
    label: "الفروع والمراحل",
    about: "أين تقف شحنات كل فرع الآن، وما وصل منها وما رجع",
    group: "now",
    permissions: ["shipments.read"],
  },
  stuck: {
    label: "المتأخرة والمعلقة",
    about: "ما لم يتحرك منذ أيام، وعند أي فرع أو مندوب، وما فات موعد تأجيله",
    group: "now",
    permissions: ["shipments.read"],
  },
  staff: {
    label: "أداء الموظفين",
    about: "ما أدخله كل موظف، واتصالاته، وتذاكره، وكم ينتظر من يسأله حتى أول رد",
    group: "people",
    permissions: ["users.read"],
  },
  calls: {
    label: "مركز الاتصال",
    about: "الاتصالات كل يوم وكل ساعة، وكم رد منهم وبماذا، وسرعة الرد على التذاكر",
    group: "people",
    permissions: ["users.read", "tickets.work"],
  },
  merchants: {
    label: "التجار غير النشطين",
    about: "من توقف عن الإرسال منذ شهر أو ثلاثة، ومن يوشك أن يتوقف، وكم كان يرسل",
    group: "people",
    permissions: ["merchants.read"],
  },
  couriers: {
    label: "أداء المندوبين",
    about: "ما سلّمه كل مندوب وما لم ينجح، وساعات تسليمه، وفروق نقده، يوماً بيوم",
    group: "people",
    permissions: ["couriers.supervise", "users.read"],
  },
  pickups: {
    label: "الاستلام من التجار",
    about: "كم طلب استلام أنجز كل مندوب، وما أنجزه في موعده، وما ذهب إليه ولم يستلم",
    group: "people",
    permissions: ["couriers.supervise", "users.read"],
  },
  daily: {
    label: "التقرير اليومي",
    about: "حركة الطلبات ونتائج التوصيل لكل يوم ومجموع الفترة حسب الفرع أو الإقليم",
    group: "happened",
    permissions: ["shipments.read"],
  },
  outcomes: {
    label: "الناجح والراجع",
    about: "ما وصل من الشحنات وما رجع، حسب المحافظة والتاجر والمندوب والفرع",
    group: "happened",
    permissions: ["shipments.read"],
  },
  entered: {
    label: "تقرير المدخلات",
    about: "كم شحنة أُدخلت كل يوم، ومن أدخلها ومن أين، وطلبات كل تاجر يوماً بيوم",
    group: "happened",
    permissions: ["shipments.read"],
  },
  repeated: {
    label: "الوصولات المكررة",
    about: "زبون له أكثر من شحنة من المتجر نفسه: طلب ثانٍ، أو إدخال مرتين",
    group: "happened",
    permissions: ["shipments.read"],
  },
  profits: {
    label: "الأرباح",
    about: "ربح كل فرع ومحافظة بعد كلفه، ثم تجاره وشحناتهم",
    group: "money",
    permissions: ["money.read"],
  },
  transport: {
    label: "كلفة النقل",
    about: "ما كلّفته الرحلات على كل مسار وعلى كل فرع، وما دُفع على النقل",
    group: "money",
    permissions: ["money.read"],
  },
  position: {
    label: "الموقف المالي",
    about: "أين مال الشركة في أي يوم: ما عندنا، وما علينا، وما بقي لنا",
    group: "money",
    permissions: ["money.read"],
    isCompanyWide: true,
  },
  settlements: {
    label: "حساب الفروع مع الإدارة",
    about: "كل توريد وتمويل بمدينه ودائنه، والرصيد بعده",
    group: "money",
    permissions: ["money.read"],
  },
} satisfies Record<string, Report>;
export type ReportName = keyof typeof ALL;
export const REPORTS: Record<ReportName, Report> = ALL;

/** اليوم الذي تُعدّ منه الشحنة. الشحنة نفسها تقع في يوم مختلف مع كل واحد منها */
export const DATE_BASES = {
  created: { label: "يوم الإضافة", said: "بيوم إضافتها" },
  stored: { label: "يوم دخول المخزن", said: "بيوم دخولها المخزن أول مرة" },
  out: { label: "يوم الخروج مع المندوب", said: "بآخر يوم خرجت فيه مع مندوب" },
  ended: { label: "يوم التسليم أو الرجوع", said: "بيوم تسليمها أو رجوعها إلى تاجرها" },
} as const;
export type DateBasis = keyof typeof DATE_BASES;
/** ما يُعدّ بيوم انتهائه انتهى كله، فلا معنى لأعمدة ما لم ينته */
export const outcomesOn = (basis: DateBasis): readonly Outcome[] =>
  basis === "ended" ? ["delivered", "partial", "returned"] : OUTCOME_CODES;
export const DATE_BASIS_CODES = Object.keys(DATE_BASES) as [DateBasis, ...DateBasis[]];

/** أطول مدة لتقرير واحد: ربع سنة. أطول منها يُقرأ شهراً شهراً */
export const REPORT_DAYS = 92;

/** «من 9 إلى 10 صباحاً». الساعة من 0 إلى 23 */
export function hourSaid(hour: number): string {
  const on12 = (of: number) => of % 12 || 12;
  return `من ${on12(hour)} إلى ${on12(hour + 1)} ${hour < 12 ? "صباحاً" : "مساءً"}`;
}

/** «يوم 5 كانون الثاني 2026»، أو «من 1 إلى 5 كانون الثاني 2026». الشهر والسنة مرة واحدة إذا لم يختلفا */
export function periodSaid(from: string, to: string): string {
  const [first, last] = [dayOfText(from), dayOfText(to)];
  const [start, end] = [formatDate(first), formatDate(last)];
  if (first === last) return `يوم ${start}`;
  const isOneMonth = first.slice(0, 7) === last.slice(0, 7);
  const isOneYear = first.slice(0, 4) === last.slice(0, 4);
  const short = isOneMonth
    ? start.slice(0, start.indexOf(" "))
    : isOneYear
      ? start.slice(0, start.lastIndexOf(" "))
      : start;
  return `من ${short} إلى ${end}`;
}
