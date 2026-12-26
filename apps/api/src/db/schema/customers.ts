/** بطاقة الزبون عند كتابة الهاتف: حدودها، وسجل من بحث ومن وافق */
import { sql } from "drizzle-orm";
import { bigint, boolean, check, index, integer, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { instant } from "./columns.ts";
import { merchantMembers } from "./merchant-team.ts";
import { merchants } from "./merchants.ts";
import { shipments } from "./shipments.ts";
import { users } from "./users.ts";

/** صف واحد يضيفه الترحيل. الشرح والقيم الأولى في ترحيل customers */
export const customerCardSettings = pgTable(
  "customer_card_settings",
  {
    id: integer("id").primaryKey().default(1),
    /** false يحصر البطاقة بشحنات التاجر نفسه */
    sharesAddresses: boolean("shares_addresses").notNull().default(true),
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
