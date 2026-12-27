/** بطاقة الزبون عند كتابة الهاتف: حدودها، وسجل من بحث ومن وافق */
import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  uuid,
} from "drizzle-orm/pg-core";
import { instant, updatedAt } from "./columns.ts";
import { merchantMembers } from "./merchant-team.ts";
import { merchants } from "./merchants.ts";
import { shipments } from "./shipments.ts";
import { tickets } from "./tickets.ts";
import { users } from "./users.ts";

/** صف واحد يضيفه الترحيل. الشرح والقيم الأولى في ترحيل customers */
export const customerCardSettings = pgTable(
  "customer_card_settings",
  {
    id: integer("id").primaryKey().default(1),
    /** false يحصر العناوين بشحنات التاجر نفسه */
    sharesAddresses: boolean("shares_addresses").notNull().default(false),
    /** false يحسب الدرجة من شحنات التاجر نفسه */
    sharesScores: boolean("shares_scores").notNull().default(false),
    userSearchesPerMinute: integer("user_searches_per_minute").notNull().default(30),
    userSearchesPerDay: integer("user_searches_per_day").notNull().default(1000),
    /** عن أرقام ليست في سجل التاجر */
    merchantSearchesPerDay: integer("merchant_searches_per_day").notNull().default(50),
    unusedSearchesAlert: integer("unused_searches_alert").notNull().default(30),
    /** عناوين زبائن غيره: بلا شحنة اليوم، ثم تنتظر الاستلام، ثم لم تُستلم بعد 3 أيام */
    unsavedPerDay: integer("unsaved_per_day").notNull().default(10),
    awaitingPickup: integer("awaiting_pickup").notNull().default(20),
    neverPickedUp: integer("never_picked_up").notNull().default(60),
  },
  (t) => [check("customer_card_settings_one_row", sql`${t.id} = 1`)],
);

/** الرقم مغطى جزئياً، ومعه بصمة تكفي لمعرفة من بحث عن رقم معين */
export const customerLookups = pgTable(
  "customer_lookups",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    at: instant("at").notNull().defaultNow(),
    /** موظف عندنا، أو موظف التاجر من تطبيقه */
    actorId: uuid("actor_id").references(() => users.id),
    memberId: integer("member_id").references(() => merchantMembers.id),
    merchantId: integer("merchant_id")
      .notNull()
      .references(() => merchants.id),
    maskedPhone: text("masked_phone").notNull(),
    phoneFingerprint: text("phone_fingerprint").notNull(),
    source: text("source", { enum: ["own", "shared", "none"] }).notNull(),
    acceptedAt: instant("accepted_at"),
    /** الشحنة التي حُفظت بعد البحث */
    shipmentId: bigint("shipment_id", { mode: "number" }).references(() => shipments.id),
  },
  (t) => [
    check("customer_lookups_one_asker", sql`num_nonnulls(${t.actorId}, ${t.memberId}) = 1`),
    index("customer_lookups_actor_idx").on(t.actorId, t.at),
    index("customer_lookups_member_idx").on(t.memberId, t.at),
    index("customer_lookups_merchant_idx").on(t.merchantId, t.at),
    index("customer_lookups_phone_idx").on(t.phoneFingerprint),
    index("customer_lookups_at_idx").on(t.at),
  ],
);

/** ما طلبه الزبون عن رقمه. البصمة تكفي للمطابقة، ولا يُقرأ الرقم منها */
export const customerPrivacy = pgTable("customer_privacy", {
  phoneFingerprint: text("phone_fingerprint").primaryKey(),
  maskedPhone: text("masked_phone").notNull(),
  /** لا يُعرض عنوانه لتاجر جديد عليه */
  hidesAddress: boolean("hides_address").notNull().default(false),
  /** ما قبله لا يدخل في درجته: انتقل الرقم إلى شخص آخر، أو اعترض وصُدّق */
  scoreFrom: instant("score_from"),
  updatedAt: updatedAt(),
});

/** شحنة أخرجناها من تقييم زبونها باعتراضه */
export const scoreExclusions = pgTable("score_exclusions", {
  shipmentId: bigint("shipment_id", { mode: "number" })
    .primaryKey()
    .references(() => shipments.id),
  ticketId: integer("ticket_id")
    .notNull()
    .references(() => tickets.id),
});

/** زبون حذفه التاجر من سجله. شحنة أحدث من الحذف تعيده */
export const customerRemovals = pgTable(
  "customer_removals",
  {
    merchantId: integer("merchant_id")
      .notNull()
      .references(() => merchants.id),
    phoneFingerprint: text("phone_fingerprint").notNull(),
    removedAt: instant("removed_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.merchantId, t.phoneFingerprint] })],
);

/** تاجر أوقفت الإدارة البطاقة عنه، أو أعادت فتح العناوين له */
export const merchantCards = pgTable("merchant_cards", {
  merchantId: integer("merchant_id")
    .primaryKey()
    .references(() => merchants.id),
  isStopped: boolean("is_stopped").notNull().default(false),
  /** ما كُشف له قبلها لا يُحسب على حده */
  reopenedAt: instant("reopened_at"),
  updatedAt: updatedAt(),
});
