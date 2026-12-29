/** التقارير: السؤال الذي يجيب عنه كل واحد، ولمن، ومن أي تاريخ تُعدّ أرقامه */
import type { Permission } from "./access.ts";
import { dayOfText } from "./day-text.ts";
import { formatDate } from "./format.ts";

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
  stages: {
    label: "الفروع والمراحل",
    about: "أين تقف شحنات كل فرع الآن، وما وصل منها وما رجع",
    group: "now",
    permissions: ["branches.read"],
  },
  profits: {
    label: "الأرباح",
    about: "ربح كل فرع ومحافظة بعد كلفه، ثم تجاره وشحناتهم",
    group: "money",
    permissions: ["money.read"],
  },
  position: {
    label: "المركز المالي",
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
export const DATE_BASIS_CODES = Object.keys(DATE_BASES) as [DateBasis, ...DateBasis[]];

/** أطول مدة لتقرير واحد: ربع سنة. أطول منها يُقرأ شهراً شهراً */
export const REPORT_DAYS = 92;

/** «يوم 5 كانون الثاني 2026»، أو «من 1 كانون الثاني 2026 إلى 5 كانون الثاني 2026» */
export function periodSaid(from: string, to: string): string {
  const [first, last] = [dayOfText(from), dayOfText(to)].map(formatDate);
  return first === last ? `يوم ${first}` : `من ${first} إلى ${last}`;
}
