/** السعر العام وقوائم الأسعار وقياس أداء الفروع */
import { GOVERNORATE_CODES } from "@dahab/shared";
import { sql } from "drizzle-orm";
import { boolean, check, index, integer, pgTable, text, unique } from "drizzle-orm/pg-core";
import { amount, createdAt, instant, updatedAt } from "./columns.ts";
import { branches } from "./organization.ts";

export const priceLists = pgTable("price_lists", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  name: text("name").notNull().unique(),
  createdAt: createdAt(),
});

/** لا يُعدَّل سعر موجود، بل يُضاف سعر جديد بتاريخ بداية، فتبقى الشحنات القديمة على سعرها */
export const prices = pgTable(
  "prices",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    /** null هو السعر العام */
    priceListId: integer("price_list_id").references(() => priceLists.id),
    originBranchId: integer("origin_branch_id").references(() => branches.id),
    governorate: text("governorate", { enum: GOVERNORATE_CODES }).notNull(),
    isCenter: boolean("is_center").notNull(),
    fee: amount("fee"),
    effectiveFrom: instant("effective_from").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("prices_lookup_idx").on(t.governorate, t.isCenter, t.priceListId),
    check("prices_fee_positive", sql`${t.fee} >= 0`),
  ],
);

/** أقل سعر يوافق عليه مدير الفرع في اتفاق مع تاجر */
export const priceFloors = pgTable(
  "price_floors",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    kind: text("kind", { enum: ["delivery", "return"] }).notNull(),
    /** null لكل الفروع */
    originBranchId: integer("origin_branch_id").references(() => branches.id),
    governorate: text("governorate", { enum: GOVERNORATE_CODES }),
    isCenter: boolean("is_center"),
    minFee: amount("min_fee").notNull(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("price_floors_target")
      .on(t.kind, t.originBranchId, t.governorate, t.isCenter)
      .nullsNotDistinct(),
    check("price_floors_positive", sql`${t.minFee} >= 0`),
    check(
      "price_floors_kind_target",
      sql`case ${t.kind}
        when 'delivery' then ${t.governorate} is not null and ${t.isCenter} is not null
        else num_nonnulls(${t.originBranchId}, ${t.governorate}, ${t.isCenter}) = 0 end`,
    ),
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
