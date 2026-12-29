import { PARCEL_SIZES } from "@dahab/shared";
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  foreignKey,
  integer,
  pgTable,
  smallint,
  text,
  unique,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { amount, createdAt, updatedAt } from "./columns.ts";
import { merchantMembers } from "./merchant-team.ts";
import { merchants, stores } from "./merchants.ts";

const preset = () => ({
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  merchantId: integer("merchant_id")
    .notNull()
    .references(() => merchants.id),
  storeId: integer("store_id"),
  name: text("name").notNull(),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/** القناة للمتجر، ويبقى رقمها صالحاً لإسناد الطلبات السابقة بعد تعطيلها. */
export const merchantSalesChannels = pgTable("merchant_sales_channels", preset(), (t) => [
  unique("sales_channel_merchant").on(t.id, t.merchantId),
  foreignKey({
    name: "sales_channel_store",
    columns: [t.storeId, t.merchantId],
    foreignColumns: [stores.id, stores.merchantId],
  }),
  uniqueIndex("sales_channel_active_name")
    .on(t.merchantId, sql`coalesce(${t.storeId}, 0)`, sql`lower(${t.name})`)
    .where(sql`${t.isActive}`),
]);

/** النموذج شخصي للعضوية التي حفظته وفي متجره وحده. */
export const merchantOrderTemplates = pgTable(
  "merchant_order_templates",
  {
    ...preset(),
    memberId: integer("member_id").notNull(),
    description: text("description"),
    pieces: smallint("pieces").notNull(),
    addsFee: boolean("adds_fee").notNull().default(false),
    codAmount: amount("cod_amount").notNull(),
    fragile: boolean("fragile").notNull(),
    parcelSize: text("parcel_size", { enum: PARCEL_SIZES }),
    channelId: integer("channel_id"),
  },
  (t) => [
    foreignKey({
      name: "order_template_store",
      columns: [t.storeId, t.merchantId],
      foreignColumns: [stores.id, stores.merchantId],
    }),
    foreignKey({
      name: "order_template_member",
      columns: [t.memberId, t.merchantId],
      foreignColumns: [merchantMembers.id, merchantMembers.merchantId],
    }),
    foreignKey({
      name: "order_template_channel",
      columns: [t.channelId, t.merchantId],
      foreignColumns: [merchantSalesChannels.id, merchantSalesChannels.merchantId],
    }),
    uniqueIndex("order_template_active_name")
      .on(t.memberId, sql`coalesce(${t.storeId}, 0)`, sql`lower(${t.name})`)
      .where(sql`${t.isActive}`),
    check("order_template_adds_fee", sql`not ${t.addsFee} or ${t.codAmount} > 0`),
    check("order_template_size", sql`${t.parcelSize} in ('small','medium','large')`),
    check("order_template_pieces", sql`${t.pieces} between 1 and 999`),
    check(
      "order_template_amount",
      sql`${t.codAmount} = 0 or (${t.codAmount} between 1000 and 1000000000 and ${t.codAmount} % 250 = 0)`,
    ),
  ],
);
