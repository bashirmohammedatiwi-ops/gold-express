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
}
/** تقرير جديد يعني سطراً هنا، وشاشته في ‎/reports/<اسمه> */
const ALL = {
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
  merchants: {
    label: "التجار المتوقفون",
    about: "من توقف عن الإرسال منذ شهر أو ثلاثة، ومن يوشك أن يتوقف، وكم كان يرسل",
    group: "people",
    permissions: ["merchants.read"],
  },
  outcomes: {
    label: "الواصلة والراجعة",
    about: "ما وصل من الشحنات وما رجع، حسب المحافظة والتاجر والمندوب والفرع",
    group: "happened",
    permissions: ["shipments.read"],
  },
  entered: {
    label: "الشحنات المدخلة",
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

/** «يوم 5 كانون الثاني 2026»، أو «من 1 كانون الثاني 2026 إلى 5 كانون الثاني 2026» */
export function periodSaid(from: string, to: string): string {
  const [first, last] = [dayOfText(from), dayOfText(to)].map(formatDate);
  return first === last ? `يوم ${first}` : `من ${first} إلى ${last}`;
}
