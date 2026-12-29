/** التغطية المؤقتة: موظف يعمل بدور آخر في فرع آخر، من يوم إلى يوم */
import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  check,
  date,
  index,
  integer,
  pgTable,
  text,
  uuid,
} from "drizzle-orm/pg-core";
import { createdAt, instant } from "./columns.ts";
import { branches } from "./organization.ts";
import { roles } from "./roles.ts";
import { users } from "./users.ts";

/** لا يُحذف منها صف: كل ما فُعل فيها يشير إليها في السجل */
export const branchCovers = pgTable(
  "branch_covers",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    userId: uuid("user_id")
      .notNull()
      .references((): AnyPgColumn => users.id),
    role: text("role")
      .notNull()
      .references(() => roles.key),
    branchId: integer("branch_id")
      .notNull()
      .references(() => branches.id),
    startsOn: date("starts_on").notNull(),
    /** آخر يوم يعمل فيه. تنتهي وحدها بعد منتصف ليله في بغداد */
    endsOn: date("ends_on").notNull(),
    reason: text("reason").notNull(),
    givenBy: uuid("given_by")
      .notNull()
      .references((): AnyPgColumn => users.id),
    givenByName: text("given_by_name").notNull(),
    createdAt: createdAt(),
    /** أُنهيت قبل موعدها */
    endedAt: instant("ended_at"),
    endedBy: uuid("ended_by").references((): AnyPgColumn => users.id),
    endedByName: text("ended_by_name"),
    endReason: text("end_reason"),
  },
  (t) => [
    index("branch_covers_user_idx").on(t.userId, t.id.desc()),
    index("branch_covers_branch_idx").on(t.branchId, t.id.desc()),
    check("branch_covers_days", sql`${t.endsOn} >= ${t.startsOn}`),
    check("branch_covers_other_gives", sql`${t.givenBy} <> ${t.userId}`),
    check(
      "branch_covers_ended",
      sql`(${t.endedAt} is null) = (${t.endedByName} is null) and (${t.endedAt} is null) = (${t.endReason} is null)`,
    ),
  ],
);

/** التغطية التي يعمل بها هذا الطلب. القاعدة تكتبها من هويته، فلا ينساها الكود ولا يغيرها */
export const coverId = () =>
  integer("cover_id")
    .references((): AnyPgColumn => branchCovers.id)
    .default(sql`app_cover_id()`);
