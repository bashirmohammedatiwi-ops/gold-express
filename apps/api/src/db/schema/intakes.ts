/** روابط الاستقبال: نظام يرسل طلباته بشكله هو. والطلب يبقى أياماً حتى تُنشأ شحنته أو تُصحح مطابقته */
import type { OrderPaths, SentOrder } from "@dahab/shared";
import { sql } from "drizzle-orm";
import { bigint, boolean, index, integer, jsonb, pgTable, text } from "drizzle-orm/pg-core";
import { createdAt } from "./columns.ts";
import { merchantKeys } from "./merchant-keys.ts";

/** لكل مفتاح رابط واحد، فله متجر المفتاح ووضعه وحدوده */
export const keyIntakes = pgTable("key_intakes", {
  keyId: integer("key_id")
    .primaryKey()
    .references(() => merchantKeys.memberId),
  tokenHash: text("token_hash").notNull().unique(),
  /** null حتى يطابق صاحبه الحقول */
  paths: jsonb("paths").$type<OrderPaths>(),
  inThousands: boolean("in_thousands").notNull().default(false),
  createdAt: createdAt(),
});

export const intakeOrders = pgTable(
  "intake_orders",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    keyId: integer("key_id")
      .notNull()
      .references(() => keyIntakes.keyId, { onDelete: "cascade" }),
    at: createdAt(),
    sent: jsonb("sent").$type<SentOrder>().notNull(),
    /** null حتى تُعرف الحقول */
    reference: text("reference"),
    problem: text("problem"),
    /** رقم شحنته. null لما لم يُنشأ بعد */
    number: text("number"),
  },
  (t) => [
    index("intake_orders_key_idx").on(t.keyId, t.id),
    index("intake_orders_open_idx").on(t.keyId, t.id).where(sql`${t.number} is null`),
    index("intake_orders_at_idx").on(t.at),
  ],
);
