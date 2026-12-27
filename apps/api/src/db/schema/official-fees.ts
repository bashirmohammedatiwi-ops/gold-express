/** رسوم تفرضها الدولة على الشحنات المسلّمة */
import { OFFICIAL_FEE_KIND_CODES } from "@dahab/shared";
import { sql } from "drizzle-orm";
import { check, date, integer, numeric, pgTable, text } from "drizzle-orm/pg-core";

/** إذا تغيّر الرسم انتهى سطره وكُتب غيره، فتبقى الأشهر الماضية على رقمها */
export const officialFees = pgTable(
  "official_fees",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    name: text("name").notNull(),
    kind: text("kind", { enum: OFFICIAL_FEE_KIND_CODES }).notNull(),
    /** دنانير عن الشحنة، أو نسبة من مئة */
    value: numeric("value", { precision: 9, scale: 2, mode: "number" }).notNull(),
    startsOn: date("starts_on").notNull(),
    /** آخر يوم يسري فيه */
    endsOn: date("ends_on"),
  },
  (t) => [
    check("official_fees_value_check", sql`${t.value} > 0`),
    check("official_fees_days_check", sql`${t.endsOn} is null or ${t.endsOn} >= ${t.startsOn}`),
  ],
);
