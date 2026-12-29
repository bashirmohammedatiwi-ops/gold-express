/** التقارير: ما يُختار لها، وما ترجعه */
import { z } from "zod";
import { daysAgo } from "../day-text.ts";
import { DATE_BASIS_CODES, REPORT_DAYS } from "../reports.ts";
import { ENTRY_SOURCES, type EntrySource } from "../shipment.ts";
import { OUTCOME_CODES, type Outcome } from "../shipment-outcomes.ts";
import { dayText, governorate, id, idText } from "./fields.ts";

/** المكان الذي يُعدّ فيه، داخل نطاق من يسأل. بلا اختيار: نطاقه كله */
export const reportPlaceQuery = z.object({
  regionId: idText.optional(),
  branchId: idText.optional(),
});
export type ReportPlace = z.output<typeof reportPlaceQuery>;

/** ما يبدأ به كل تقرير حين يُفتح */
export const FIRST_PERIOD = { from: daysAgo(6), to: daysAgo(0) } as const;
const DAY_MS = 86_400_000;
/** أيام التقرير ومكانه، وأول يوم وآخره داخلان فيه */
export const reportQuery = reportPlaceQuery
  .extend({ from: dayText.prefault(FIRST_PERIOD.from), to: dayText.prefault(FIRST_PERIOD.to) })
  .superRefine(({ from, to }, ctx) => {
    const days = (Date.parse(to) - Date.parse(from)) / DAY_MS;
    const wrong = (path: string, message: string) =>
      ctx.addIssue({ code: "custom", path: [path], message });
    if (days < 0) wrong("to", "آخر يوم قبل أول يوم");
    if (days >= REPORT_DAYS) wrong("from", `أطول مدة للتقرير ${REPORT_DAYS} يوماً`);
  });
export type ReportQuery = z.output<typeof reportQuery>;

const count = z.number().int();

/** ما عند كل فرع الآن بمراحله، وما انتهى فيه في الأيام المختارة */
const branchStages = z.object({
  fresh: count,
  pickedUp: count,
  atWarehouse: count,
  inTransit: count,
  outForDelivery: count,
  /** من المفتوحة، بلا حركة أكثر من LATE_HOURS */
  late: count,
  delivered: count,
  returned: count,
});
export type BranchStages = z.infer<typeof branchStages>;
export const stagesReportSchema = z.object({
  /** الأكثر متأخراً أولاً */
  items: z.array(branchStages.extend({ id, name: z.string(), regionName: z.string().nullable() })),
  total: branchStages,
});
export type StagesReport = z.infer<typeof stagesReportSchema>;
export type StagesRow = StagesReport["items"][number];

/** صفحة من تقرير طويل. المجموع لكل صفوفه لا لصفحتها */
export const REPORT_ROWS = 50;
const page = z.coerce.number().int().min(1).max(1000).default(1);

export const OUTCOMES_BY = {
  governorate: "المحافظة",
  merchant: "التاجر",
  store: "المتجر",
  courier: "المندوب",
  toBranch: "فرع التوصيل",
  fromBranch: "فرع المصدر",
} as const;
export type OutcomesBy = keyof typeof OUTCOMES_BY;
export const OUTCOMES_SORTS = {
  total: "الأكثر شحنات",
  returned: "الأكثر رجوعاً",
  failed: "الأكثر تعذّراً",
  share: "الأقل وصولاً",
} as const;
export const outcomesReportQuery = reportQuery.and(
  z.object({
    basis: z.enum(DATE_BASIS_CODES).default("created"),
    by: z.enum(Object.keys(OUTCOMES_BY) as [OutcomesBy, ...OutcomesBy[]]).default("governorate"),
    sort: z.enum(Object.keys(OUTCOMES_SORTS) as [keyof typeof OUTCOMES_SORTS]).default("total"),
    page,
  }),
);
export type OutcomesReportQuery = z.output<typeof outcomesReportQuery>;

const outcomeCounts = z.object({
  total: count,
  ...(Object.fromEntries(OUTCOME_CODES.map((code) => [code, count])) as Record<
    Outcome,
    typeof count
  >),
});
export type OutcomeCounts = z.infer<typeof outcomeCounts>;
export const outcomesReportSchema = z.object({
  items: z.array(
    outcomeCounts.extend({
      /** رقم التاجر أو الفرع، أو رمز المحافظة. null لما ليس له متجر أو مندوب أو منطقة */
      key: z.string().nullable(),
      name: z.string(),
      /** تاجر المتجر */
      note: z.string().nullable(),
    }),
  ),
  total: outcomeCounts,
  /** عدد الصفوف كلها */
  rows: count,
});
export type OutcomesReport = z.infer<typeof outcomesReportSchema>;
export type OutcomesRow = OutcomesReport["items"][number];

export const ENTERED_BY = {
  day: "اليوم",
  who: "من أدخلها",
  merchant: "التاجر",
  branch: "الفرع",
} as const;
export type EnteredBy = keyof typeof ENTERED_BY;
export const enteredReportQuery = reportQuery.and(
  z.object({
    by: z.enum(Object.keys(ENTERED_BY) as [EnteredBy, ...EnteredBy[]]).default("day"),
    merchantId: idText.optional(),
    enteredBy: z.uuid().optional(),
    page,
  }),
);
export type EnteredReportQuery = z.output<typeof enteredReportQuery>;
const enteredCounts = z.object({
  total: count,
  ...(Object.fromEntries(ENTRY_SOURCES.map((source) => [source, count])) as Record<
    EntrySource,
    typeof count
  >),
  /** عند تجارها أو مع من يستلم منهم */
  notStored: count,
});
export type EnteredCounts = z.infer<typeof enteredCounts>;
export const enteredReportSchema = z.object({
  /** الأيام بترتيبها ولو لم يدخل فيها شيء، وغيرها الأكثر أولاً */
  items: z.array(
    enteredCounts.extend({
      /** اليوم نفسه، أو رقم الموظف أو التاجر أو الفرع. null لما أدخله التجار */
      key: z.string().nullable(),
      name: z.string(),
      /** ما أُدخل كل يوم من أيام التقرير بترتيبها. فارغة حين يكون الصف يوماً */
      days: z.array(count),
    }),
  ),
  total: enteredCounts,
  rows: count,
});
export type EnteredReport = z.infer<typeof enteredReportSchema>;
export type EnteredRow = EnteredReport["items"][number];

export const STUCK_BY = {
  branch: "الفرع",
  stage: "المرحلة",
  courier: "المندوب",
  merchant: "التاجر",
} as const;
export type StuckBy = keyof typeof STUCK_BY;
export const stuckReportQuery = reportPlaceQuery.extend({
  by: z.enum(Object.keys(STUCK_BY) as [StuckBy, ...StuckBy[]]).default("branch"),
  page,
});
export type StuckReportQuery = z.output<typeof stuckReportQuery>;
/** عناوين الأعمدة. الأبعد جزء من الأقرب: ما وقف منذ 7 أيام واقف منذ 3 */
export const STUCK_LABELS = {
  open: "لم تنته بعد",
  late: "متأخرة",
  days3: "منذ 3 أيام",
  days7: "منذ أسبوع",
  days14: "منذ أسبوعين",
  postponed: "فات موعد تأجيلها",
} as const;
const stuckCounts = z.object({
  open: count,
  /** بلا حركة أكثر من LATE_HOURS، ومنها ما بعدها */
  late: count,
  days3: count,
  days7: count,
  days14: count,
  /** أُجلت إلى يوم مضى */
  postponed: count,
});
export type StuckCounts = z.infer<typeof stuckCounts>;
export const stuckReportSchema = z.object({
  items: z.array(stuckCounts.extend({ key: z.string().nullable(), name: z.string() })),
  total: stuckCounts,
  rows: count,
});
export type StuckReport = z.infer<typeof stuckReportSchema>;
export type StuckRow = StuckReport["items"][number];

/** منذ كم يوماً لم تصلنا شحنة من التاجر */
export const SILENT_DAYS = { soon: 7, month: 30, quarter: 90 } as const;
/** من كان يرسل أقل منها في الشهر لا يقلقنا أسبوع بلا شحنة منه */
export const USUAL_ORDERS = 4;
export const SILENCES = {
  soon: "على وشك التوقف",
  month: "متوقف منذ 30 يوماً",
  quarter: "متوقف منذ 90 يوماً",
  never: "لم يرسل أبداً",
} as const;
export type Silence = keyof typeof SILENCES;
export const merchantsReportQuery = reportPlaceQuery.extend({
  silence: z.enum(Object.keys(SILENCES) as [Silence, ...Silence[]]).default("soon"),
  page,
});
export type MerchantsReportQuery = z.output<typeof merchantsReportQuery>;
export const merchantsReportSchema = z.object({
  /** الأكثر إرسالاً قبل توقفه أولاً */
  items: z.array(
    z.object({
      id,
      name: z.string(),
      branchName: z.string(),
      silence: z.enum(Object.keys(SILENCES) as [Silence, ...Silence[]]),
      /** null: لم يرسل أبداً */
      lastDay: z.string().nullable(),
      /** أيام توقفه، أو أيام حسابه عندنا إن لم يرسل */
      days: count,
      /** شحناته في الثلاثين يوماً التي تنتهي بآخر شحنة له */
      before: count,
    }),
  ),
  counts: z.object({ soon: count, month: count, quarter: count, never: count }),
  /** في الحالة المختارة */
  rows: count,
});
export type MerchantsReport = z.infer<typeof merchantsReportSchema>;
export type MerchantsRow = MerchantsReport["items"][number];

export const repeatedReportQuery = reportQuery.and(z.object({ page }));
export type RepeatedReportQuery = z.output<typeof repeatedReportQuery>;
export const repeatedReportSchema = z.object({
  items: z.array(
    z.object({
      /** آخر شحنة منها. بها تُفتح البقية، فلا يُكتب هاتف في رابط */
      number: z.string(),
      merchantName: z.string(),
      storeName: z.string().nullable(),
      recipientName: z.string().nullable(),
      /** مخفي جزئياً */
      phone: z.string(),
      governorate,
      count,
      /** ما لم ينته منها */
      open: count,
      lastAt: z.iso.datetime(),
    }),
  ),
  /** كم زبوناً، وكم شحنة لهم */
  rows: count,
  shipments: count,
});
export type RepeatedReport = z.infer<typeof repeatedReportSchema>;
export type RepeatedRow = RepeatedReport["items"][number];
