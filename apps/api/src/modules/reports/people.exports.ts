/** ملفات التقارير عمن يعمل معنا: التجار والمندوبون والموظفون */
import { type MerchantsRow, merchantsReportQuery, REPORTS, SILENCES } from "@dahab/shared";
import type { Db } from "../../db/client.ts";
import { type Column, sheet } from "../../exports/document.ts";
import type { Exporter } from "../../exports/exporter.ts";
import type { App } from "../../http/module.ts";
import { merchantsReport } from "./merchants.ts";
import { placeFilters } from "./report-places.ts";
import { EVERY_ROW, reportFile } from "./reports.exports.ts";

const MERCHANTS: Column<MerchantsRow>[] = [
  { label: "التاجر", width: 24, value: (r) => r.name },
  { label: "الفرع", width: 20, value: (r) => r.branchName },
  { label: "آخر شحنة", width: 16, value: (r) => r.lastDay },
  { label: "منذ كم يوم", kind: "number", value: (r) => r.days },
  { label: "كان يرسل في الشهر", kind: "number", value: (r) => r.before, total: true },
];

export function peopleExports(app: App, exporter: Exporter, db: Db): void {
  exporter.route(app, {
    ...reportFile("merchants"),
    query: merchantsReportQuery,
    filters: (query) => [...placeFilters(query), ["الحال", SILENCES[query.silence]]],
    read: async (actor, query) => ({
      title: REPORTS.merchants.label,
      sheets: [
        sheet(
          SILENCES[query.silence],
          MERCHANTS,
          (await merchantsReport(db, actor, { ...query, page: 1 }, EVERY_ROW)).items,
        ),
      ],
    }),
  });
}
