/** التقارير: ما يُختار لها، وما ترجعه */
import { z } from "zod";
import { daysAgo } from "../day-text.ts";
import { DATE_BASIS_CODES, REPORT_DAYS } from "../reports.ts";
import { OUTCOME_CODES, type Outcome } from "../shipment-outcomes.ts";
import { dayText, id, idText } from "./fields.ts";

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
