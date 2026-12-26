/** علامة قاعدة التدريب. فيها سطر واحد، والقاعدة الحقيقية بلا سطر */
import { sql } from "drizzle-orm";
import { boolean, check, pgTable } from "drizzle-orm/pg-core";

export const trainingDatabase = pgTable(
  "training_database",
  { isTraining: boolean("is_training").primaryKey() },
  (t) => [check("training_database_one_row", sql`${t.isTraining}`)],
);
