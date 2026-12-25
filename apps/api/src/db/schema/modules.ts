/** مفاتيح تشغيل الأقسام الاختيارية */
import { boolean, integer, pgTable, text, unique } from "drizzle-orm/pg-core";
import { updatedAt } from "./columns.ts";
import { branches } from "./organization.ts";

export const moduleSwitches = pgTable(
  "module_switches",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    module: text("module").notNull(),
    /** فارغ للشركة كلها. مفتاح الفرع يغلب مفتاح الشركة */
    branchId: integer("branch_id").references(() => branches.id),
    enabled: boolean("enabled").notNull(),
    updatedAt: updatedAt(),
  },
  (t) => [unique("module_switches_module_branch").on(t.module, t.branchId).nullsNotDistinct()],
);
