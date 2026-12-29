/** التقارير: ما يُختار لها، وما ترجعه */
import { z } from "zod";
import { daysAgo } from "../day-text.ts";
import { DATE_BASIS_CODES, REPORT_DAYS } from "../reports.ts";
import { ENTRY_SOURCES, type EntrySource } from "../shipment.ts";
import { OUTCOME_CODES, type Outcome } from "../shipment-outcomes.ts";
import { WORK_STAGE_CODES } from "../work-stages.ts";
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

/** نشاط الفرع يومياً من دون أي أرصدة أو مبالغ محصّلة. */
const dailyCounts = z.object({
  created: count,
  outForDelivery: count,
  deliveredOfOut: count,
  delivered: count,
  forced: count,
  failed: count,
  returned: count,
});
export const dailyReportSchema = z.object({
  items: z.array(dailyCounts.extend({ day: z.iso.date() })),
  total: dailyCounts,
});
export type DailyReport = z.infer<typeof dailyReportSchema>;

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

/** حال الشحنات الآن، فلا أيام لها */
const pile = z.object({
  count,
  /** منها، بلا حركة أكثر من LATE_HOURS */
  late: count,
});
export const mapReportSchema = z.object({
  /** كل المراحل بترتيبها، ولو فرغت */
  stages: z.array(
    pile.extend({
      stage: z.enum(WORK_STAGE_CODES),
      /** الفرع الذي فيه أكثر ما تأخر منها. null لفرع واحد أو لما لم يتأخر منه شيء */
      worst: z.object({ id, name: z.string(), late: count }).nullable(),
    }),
  ),
  /** الأكثر متأخراً أولاً، ومعه المرحلة التي يتأخر فيها أكثر. فارغة لفرع واحد */
  branches: z.array(
    pile.extend({ id, name: z.string(), stage: z.enum(WORK_STAGE_CODES).nullable() }),
  ),
  total: pile,
});
export type MapReport = z.infer<typeof mapReportSchema>;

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

export const COURIERS_BY = { courier: "المندوب", day: "اليوم" } as const;
export type CouriersBy = keyof typeof COURIERS_BY;
export const COURIERS_SORTS = {
  delivered: "الأكثر تسليماً",
  success: "الأقل نجاحاً",
  failed: "الأكثر تعذّراً",
  differences: "الأكثر فروقاً في النقد",
} as const;
export const couriersReportQuery = reportQuery.and(
  z.object({
    by: z.enum(Object.keys(COURIERS_BY) as [CouriersBy, ...CouriersBy[]]).default("courier"),
    courierId: z.uuid().optional(),
    sort: z.enum(Object.keys(COURIERS_SORTS) as [keyof typeof COURIERS_SORTS]).default("delivered"),
    page,
  }),
);
export type CouriersReportQuery = z.output<typeof couriersReportQuery>;
/** الوسيط: نصفها أسرع منه. ومعه من كم شحنة حُسب، فلا يُحكم على أحد من ثلاث شحنات */
const median = { value: z.number().nullable(), sample: count };
const courierCounts = {
  /** زيارات انتهت بتسليم، وزيارات لم تنجح */
  delivered: count,
  failed: count,
  /** إقفالات نقده التي بقي فيها فرق بعد العدّ. null لمن لا يرى النقد */
  differences: count.nullable(),
};
export const couriersReportSchema = z.object({
  items: z.array(
    z.object({
      ...courierCounts,
      key: z.string(),
      name: z.string(),
      /** فرعه */
      note: z.string().nullable(),
      /** أيام عمله. وحين يكون الصف يوماً: كم مندوباً عمل فيه */
      worked: count,
      /** ساعات من خروج الشحنة معه إلى تسليمها. null لأيام المكان كله، فهي لمندوب بعينه */
      hours: z.object(median).nullable(),
      /** ما سلّمه كل يوم. فارغة حين يكون الصف يوماً */
      days: z.array(count),
    }),
  ),
  total: z.object(courierCounts),
  rows: count,
});
export type CouriersReport = z.infer<typeof couriersReportSchema>;
export type CouriersRow = CouriersReport["items"][number];

export const STAFF_SORTS = {
  entered: "الأكثر إدخالاً",
  calls: "الأكثر اتصالاً",
  closed: "الأكثر تذاكر",
  slowest: "الأبطأ في أول رد",
} as const;
export const staffReportQuery = reportQuery.and(
  z.object({
    sort: z.enum(Object.keys(STAFF_SORTS) as [keyof typeof STAFF_SORTS]).default("entered"),
    page,
  }),
);
export type StaffReportQuery = z.output<typeof staffReportQuery>;
const staffCounts = {
  /** شحنات أدخلها */
  entered: count,
  /** اتصالات متابعة، والشحنات التي كانت بشأنها */
  calls: count,
  called: count,
  /** تذاكر دعم كانت بيده وانتهت */
  closed: count,
  /** دقائق من فتح التذكرة إلى أول رد كتبه هو */
  firstAnswer: z.object(median),
};
export const staffReportSchema = z.object({
  items: z.array(
    z.object({ ...staffCounts, key: z.string(), name: z.string(), note: z.string().nullable() }),
  ),
  total: z.object(staffCounts),
  rows: count,
});
export type StaffReport = z.infer<typeof staffReportSchema>;
export type StaffRow = StaffReport["items"][number];

export const CALLS_BY = {
  day: "اليوم",
  hour: "الساعة",
  who: "الموظف",
  result: "الجواب",
  branch: "الفرع",
} as const;
export type CallsBy = keyof typeof CALLS_BY;
export const callsReportQuery = reportQuery.and(
  z.object({
    by: z.enum(Object.keys(CALLS_BY) as [CallsBy, ...CallsBy[]]).default("day"),
    page,
  }),
);
export type CallsReportQuery = z.output<typeof callsReportQuery>;
const callCounts = z.object({
  calls: count,
  /** تكلمنا مع أحد */
  reached: count,
  /** انتهت بموعد جديد، أو براجع */
  dates: count,
  returns: count,
  shipments: count,
});
export type CallCounts = z.infer<typeof callCounts>;
export const callsReportSchema = z.object({
  /** الأيام والساعات بترتيبها، وغيرها الأكثر أولاً */
  items: z.array(callCounts.extend({ key: z.string(), name: z.string() })),
  total: callCounts,
  rows: count,
  /** تذاكر الدعم التي فُتحت في هذه الأيام */
  tickets: z.object({ opened: count, answered: count, firstAnswer: z.object(median) }),
});
export type CallsReport = z.infer<typeof callsReportSchema>;
export type CallsRow = CallsReport["items"][number];

export const pickupsReportQuery = reportQuery.and(z.object({ page }));
export type PickupsReportQuery = z.output<typeof pickupsReportQuery>;
const pickupCounts = z.object({
  /** المطلوبة في هذه الأيام، وما استُلم منها، وما استُلم قبل موعده */
  asked: count,
  done: count,
  onTime: count,
  /** ذهب إلى التاجر ولم يستلم */
  missed: count,
});
export type PickupCounts = z.infer<typeof pickupCounts>;
export const pickupsReportSchema = z.object({
  items: z.array(
    pickupCounts.extend({
      /** null: لم تُسند إلى أحد */
      key: z.string().nullable(),
      name: z.string(),
      note: z.string().nullable(),
    }),
  ),
  total: pickupCounts,
  rows: count,
});
export type PickupsReport = z.infer<typeof pickupsReportSchema>;
export type PickupsRow = PickupsReport["items"][number];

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
