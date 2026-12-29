/** أرقام عمل الفروع وعطلها */
import type { CourierRate, WorkRules } from "@dahab/shared";
import { date, integer, jsonb, pgTable, text, unique } from "drizzle-orm/pg-core";
import { updatedAt } from "./columns.ts";
import { branches } from "./organization.ts";

export const workRules = pgTable(
  "work_rules",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    /** null للشركة كلها. ما يحدده الفرع يغلبها */
    branchId: integer("branch_id").references(() => branches.id),
    /** ما حُدد هنا فقط. الناقص يُؤخذ من الشركة ثم من القيم الأولية في shared/work-rules.ts */
    rules: jsonb("rules").$type<Partial<WorkRules>>().notNull(),
    /** أيام العطلة الأسبوعية، والأحد 0. null يتبع الشركة */
    daysOff: integer("days_off").array(),
    /** عمولة المندوب حسب المكان في هذا المستوى، تغلب courierCommission هنا */
    courierRates: jsonb("courier_rates").$type<CourierRate[]>().notNull().default([]),
    updatedAt: updatedAt(),
  },
  (t) => [unique("work_rules_branch").on(t.branchId).nullsNotDistinct()],
);

export const holidays = pgTable(
  "holidays",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    /** null للشركة كلها */
    branchId: integer("branch_id").references(() => branches.id),
    day: date("day").notNull(),
    name: text("name").notNull(),
  },
  (t) => [unique("holidays_day_branch").on(t.day, t.branchId).nullsNotDistinct()],
);
