/** مجموع أجوبة واجهة الربط في كل دقيقة. دقيقة بلا صف: كنا متوقفين */

import { sql } from "drizzle-orm";
import { boolean, integer, pgTable } from "drizzle-orm/pg-core";
import { instant } from "./columns.ts";

const accounts = (name: string) => integer(name).array().notNull().default(sql`'{}'`);

export const linkMinutes = pgTable("link_minutes", {
  at: instant("at").primaryKey(),
  requests: integer("requests").notNull(),
  failed: integer("failed").notNull(),
  /** من أصابه الفشل، ومن أصابه البطء. نكتفي باثنين */
  failedFor: accounts("failed_for"),
  slow: integer("slow").notNull(),
  slowFor: accounts("slow_for"),
  /** إشعارات لم نرسلها في وقتها */
  isLate: boolean("is_late").notNull(),
});
