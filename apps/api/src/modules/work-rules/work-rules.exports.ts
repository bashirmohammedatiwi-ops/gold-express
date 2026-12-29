/** ملف أرقام عمل الفرع */
import {
  formatDate,
  type Holiday,
  ratesText,
  ruleShown,
  WEEKDAYS,
  WORK_RULE_CODES,
  WORK_RULES,
  workRulesQuery,
} from "@dahab/shared";
import { type Column, facts, sheet } from "../../exports/document.ts";
import type { Exporter } from "../../exports/exporter.ts";
import { named } from "../../exports/filters.ts";
import type { App } from "../../http/module.ts";
import type { WorkRulesService } from "./work-rules.service.ts";

const HOLIDAYS: Column<Holiday>[] = [
  { label: "اليوم", value: (h) => formatDate(h.day) },
  { label: "العطلة", value: (h) => h.name },
  { label: "لمن", value: (h) => (h.forCompany ? "الشركة كلها" : "هذا الفرع") },
];

export function workRulesExports(app: App, exporter: Exporter, rules: WorkRulesService): void {
  exporter.route(app, {
    name: "work-rules",
    permissions: ["branches.read"],
    query: workRulesQuery,
    filters: (query) => [["الفرع", named("branch", query.branchId)]],
    read: async (actor, { branchId }) => {
      const view = await rules.get(actor, branchId ?? null);
      return {
        title: "أرقام عمل الفروع",
        sheets: [
          facts("الأرقام", [
            ...WORK_RULE_CODES.map((code): [string, string | number] => {
              const { label, unit } = WORK_RULES[code];
              return [unit ? `${label} (${unit})` : label, ruleShown(code, view.rules[code])];
            }),
            [
              "عمولة المندوب حسب المكان (د.ع)",
              ratesText(view.own.courierRates) ?? ratesText(view.companyRates) ?? "لا تختلف",
            ],
            ["العطلة الأسبوعية", view.daysOff.map((day) => WEEKDAYS[day]).join("، ") || "لا توجد"],
          ]),
          sheet("العطل القادمة", HOLIDAYS, view.holidays),
        ],
      };
    },
  });
}
