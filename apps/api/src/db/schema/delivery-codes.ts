/** رموز التسليم: كل رمز أُرسل لشحنة، ومن أصدره، ومتى كُتب صحيحاً */
import { CODE_WAY_CODES } from "@dahab/shared";
import { sql } from "drizzle-orm";
import { bigint, check, index, integer, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { createdAt, instant } from "./columns.ts";
import { shipments } from "./shipments.ts";
import { users } from "./users.ts";

export const deliveryCodes = pgTable(
  "delivery_codes",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    shipmentId: bigint("shipment_id", { mode: "number" })
      .notNull()
      .references(() => shipments.id),
    /** بعهدة من كانت. رمز طلبه مندوب لا ينفع غيره */
    courierId: uuid("courier_id")
      .notNull()
      .references(() => users.id),
    way: text("way", { enum: CODE_WAY_CODES }).notNull(),
    codeHash: text("code_hash").notNull(),
    tries: integer("tries").notNull().default(0),
    issuedBy: uuid("issued_by")
      .notNull()
      .references(() => users.id),
    issuedByName: text("issued_by_name").notNull(),
    createdAt: createdAt(),
    expiresAt: instant("expires_at").notNull(),
    usedAt: instant("used_at"),
  },
  (t) => [
    index("delivery_codes_shipment_idx").on(t.shipmentId, t.createdAt),
    index("delivery_codes_substitute_idx")
      .on(t.usedAt)
      .where(sql`${t.way} = 'substitute' and ${t.usedAt} is not null`),
    // ما لم يكتبه أحد يُحذف بعد مدة، وهذا فهرسه وحده
    index("delivery_codes_unused_idx").on(t.expiresAt).where(sql`${t.usedAt} is null`),
    // لا يصدر المندوب لنفسه رمزاً بديلاً
    check("delivery_codes_other", sql`${t.way} <> 'substitute' or ${t.issuedBy} <> ${t.courierId}`),
  ],
);
