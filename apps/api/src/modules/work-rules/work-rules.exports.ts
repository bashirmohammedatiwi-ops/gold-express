/** ملف أرقام عمل الفرع */
import {
  formatDate,
  type Holiday,
  ratesText,
  ruleShown,
  WEEKDAYS,
  WORK_RULE_CODES,
  WORK_RULES,
  type WorkRule,
  type WorkRulesView,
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

const numbersOf = ({ rules, defaults, own, changes }: WorkRulesView): Column<WorkRule>[] => [
  { label: "الرقم", value: (code) => WORK_RULES[code].label },
  { label: "القيمة", value: (code) => ruleShown(code, rules[code]) },
  { label: "الوحدة", value: (code) => WORK_RULES[code].unit },
  { label: "محدد هنا", value: (code) => (own.rules[code] === undefined ? "لا" : "نعم") },
  { label: "بلا تحديد يكون", value: (code) => ruleShown(code, defaults[code]) },
  { label: "آخر من غيّره", value: (code) => changes[code]?.by ?? "" },
  { label: "متى", value: (code) => changes[code]?.at ?? null, kind: "moment" },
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
          sheet("الأرقام", numbersOf(view), WORK_RULE_CODES),
          facts("أيام العمل", [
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
