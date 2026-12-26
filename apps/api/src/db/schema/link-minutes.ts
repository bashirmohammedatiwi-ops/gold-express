/** مجموع أجوبة واجهة الربط في كل دقيقة. دقيقة بلا صف: كنا متوقفين */
import { boolean, integer, pgTable } from "drizzle-orm/pg-core";
import { instant } from "./columns.ts";

export const linkMinutes = pgTable("link_minutes", {
  at: instant("at").primaryKey(),
  requests: integer("requests").notNull(),
  failed: integer("failed").notNull(),
  slow: integer("slow").notNull(),
  /** إشعارات لم نرسلها في وقتها */
  isLate: boolean("is_late").notNull(),
});
