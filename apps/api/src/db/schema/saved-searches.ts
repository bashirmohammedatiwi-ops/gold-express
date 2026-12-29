/** بحوث يحفظها الموظف لنفسه فوق قائمة الشحنات */
import type { SavedSearch } from "@dahab/shared";
import { integer, jsonb, pgTable, text, unique, uuid } from "drizzle-orm/pg-core";
import { createdAt } from "./columns.ts";
import { users } from "./users.ts";

export const savedSearches = pgTable(
  "saved_searches",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    name: text("name").notNull(),
    filters: jsonb("filters").$type<SavedSearch["filters"]>().notNull(),
    createdAt: createdAt(),
  },
  (t) => [unique("saved_searches_name").on(t.userId, t.name)],
);
