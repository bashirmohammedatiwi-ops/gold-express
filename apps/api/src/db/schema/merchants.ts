/** المناطق والتجار والأسعار */
import { GOVERNORATE_CODES } from "@dahab/shared";
import { sql } from "drizzle-orm";
import { boolean, check, index, integer, pgTable, text, uniqueIndex } from "drizzle-orm/pg-core";
import { amount, createdAt, instant, updatedAt } from "./columns.ts";
import { branches } from "./organization.ts";

export const areas = pgTable(
  "areas",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    governorate: text("governorate", { enum: GOVERNORATE_CODES }).notNull(),
    name: text("name").notNull(),
    isCenter: boolean("is_center").notNull(),
    /** الفرع الذي يوصل إلى هذه المنطقة */
    branchId: integer("branch_id")
      .notNull()
      .references(() => branches.id),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("areas_governorate_name").on(t.governorate, t.name)],
);

export const priceLists = pgTable("price_lists", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  name: text("name").notNull().unique(),
  createdAt: createdAt(),
});

export const merchants = pgTable(
  "merchants",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    name: text("name").notNull(),
    phone: text("phone").notNull().unique(),
    /** الفرع الذي سجّله، وهو من يحاسبه */
    branchId: integer("branch_id")
      .notNull()
      .references(() => branches.id),
    priceListId: integer("price_list_id").references(() => priceLists.id),
    address: text("address"),
    goodsType: text("goods_type"),
    allowOpen: boolean("allow_open").notNull().default(false),
    isActive: boolean("is_active").notNull().default(true),
    stopReason: text("stop_reason"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("merchants_branch_idx").on(t.branchId)],
);

/** لا يُعدَّل سعر موجود، بل يُضاف سعر جديد بتاريخ بداية، فتبقى الشحنات القديمة على سعرها */
export const prices = pgTable(
  "prices",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    merchantId: integer("merchant_id").references(() => merchants.id),
    priceListId: integer("price_list_id").references(() => priceLists.id),
    originBranchId: integer("origin_branch_id").references(() => branches.id),
    governorate: text("governorate", { enum: GOVERNORATE_CODES }).notNull(),
    isCenter: boolean("is_center").notNull(),
    fee: amount("fee"),
    effectiveFrom: instant("effective_from").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("prices_lookup_idx").on(t.governorate, t.isCenter, t.merchantId, t.priceListId),
    check("prices_one_owner", sql`${t.merchantId} is null or ${t.priceListId} is null`),
    check("prices_fee_positive", sql`${t.fee} >= 0`),
  ],
);

/** قياس أداء داخلي، لا يدخل الدفتر ولا يصير ديناً بين الفروع */
export const feeShares = pgTable(
  "fee_shares",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    /** فرع التوصيل. null هو الافتراضي */
    branchId: integer("branch_id").references(() => branches.id),
    isCenter: boolean("is_center").notNull(),
    destinationShare: amount("destination_share").notNull(),
    effectiveFrom: instant("effective_from").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("fee_shares_lookup_idx").on(t.isCenter, t.branchId),
    check("fee_shares_positive", sql`${t.destinationShare} >= 0`),
  ],
);
