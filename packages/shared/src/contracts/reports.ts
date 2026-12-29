/** التقارير: ما يُختار لها، وما ترجعه */
import { z } from "zod";
import { daysAgo } from "../day-text.ts";
import { REPORT_DAYS } from "../reports.ts";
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
