/** حدود الشركة كلها على ما تدفعه قبل وصول ماله. كل تغيير سطر جديد، والأخير يسري. بلا سطر يبقى الباب مغلقاً */
import { COMPANY_LIMIT_KINDS } from "@dahab/shared";
import { index, integer, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { amount, createdAt } from "./columns.ts";
import { users } from "./users.ts";

export const companyLimits = pgTable(
  "company_limits",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    kind: text("kind", { enum: COMPANY_LIMIT_KINDS }).notNull(),
    amount: amount("amount").notNull(),
    setBy: uuid("set_by")
      .notNull()
      .references(() => users.id),
    setByName: text("set_by_name").notNull(),
    at: createdAt(),
  },
  (t) => [index("company_limits_kind_idx").on(t.kind, t.id)],
);
