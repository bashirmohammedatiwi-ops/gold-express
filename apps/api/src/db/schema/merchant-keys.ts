/** مفاتيح ربط أنظمة التجار. بصمة المفتاح وحدها محفوظة */
import { KEY_MODES, KEY_WORK_NAMES } from "@dahab/shared";
import { sql } from "drizzle-orm";
import { check, date, foreignKey, index, integer, pgTable, text } from "drizzle-orm/pg-core";
import { createdAt, instant } from "./columns.ts";
import { merchantMembers } from "./merchant-team.ts";
import { merchants } from "./merchants.ts";
import { partners } from "./partners.ts";

export const merchantKeys = pgTable(
  "merchant_keys",
  {
    /** صفه في فريق التاجر: منه صلاحياته ومتاجره، وباسمه يُكتب ما يفعله */
    memberId: integer("member_id").primaryKey(),
    merchantId: integer("merchant_id")
      .notNull()
      .references(() => merchants.id),
    name: text("name").notNull(),
    mode: text("mode", { enum: KEY_MODES }).notNull(),
    work: text("work", { enum: KEY_WORK_NAMES }).notNull(),
    /** يعمل به الشريك باسم هذا التاجر. لا سر له، ويوقفه صاحب الحساب كأي مفتاح */
    partnerId: integer("partner_id").references(() => partners.merchantId),
    keyHash: text("key_hash").notNull().unique(),
    tail: text("tail").notNull(),
    /** المفتاح الذي قبله، يعمل معه حتى ينتهي وقته */
    oldHash: text("old_hash").unique(),
    oldEndsAt: instant("old_ends_at"),
    addresses: text("addresses").array().notNull(),
    pausedAt: instant("paused_at"),
    lastUsedAt: instant("last_used_at"),
    /** كم شحنة أنشأ في يومه الأخير. قفزة مفاجئة توقفه مؤقتاً */
    countedDay: date("counted_day"),
    createdThatDay: integer("created_that_day").notNull().default(0),
    /** أعاده صاحبه في هذا اليوم وهو يعرف العدد، فلا يتوقف فيه ثانية */
    trustedDay: date("trusted_day"),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({
      name: "merchant_keys_member",
      columns: [t.memberId, t.merchantId],
      foreignColumns: [merchantMembers.id, merchantMembers.merchantId],
    }),
    index("merchant_keys_merchant_idx").on(t.merchantId),
    check("merchant_keys_old_ends", sql`(${t.oldHash} is null) = (${t.oldEndsAt} is null)`),
  ],
);
