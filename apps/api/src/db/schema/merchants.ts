/** المناطق والتجار ومتاجرهم */
import { GOVERNORATE_CODES, PAYOUT_METHODS } from "@dahab/shared";
import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  boolean,
  check,
  index,
  integer,
  pgTable,
  text,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { createdAt, instant, updatedAt } from "./columns.ts";
import { branches } from "./organization.ts";
import { partners } from "./partners.ts";
import { priceLists } from "./prices.ts";
import { users } from "./users.ts";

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

export const merchants = pgTable(
  "merchants",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    name: text("name").notNull(),
    phone: text("phone").notNull().unique(),
    /** رقمه في النظام القديم إذا نُقل منه. به تُعرف شحناته وأرصدته في ملفات النقل */
    oldNumber: text("old_number").unique(),
    /** الفرع الذي سجّله، وهو من يحاسبه */
    branchId: integer("branch_id")
      .notNull()
      .references(() => branches.id),
    priceListId: integer("price_list_id").references(() => priceLists.id),
    /** الشريك الذي فتح حسابه: له سعره المتفق عليه، ومعه حسابه إذا اتفقنا. من انضم إليه لاحقاً لا يتغير */
    partnerId: integer("partner_id").references((): AnyPgColumn => partners.merchantId),
    /** من يستلم ماله مع مال غيره: شريكه، أو الحساب الذي ضُم إليه. null يستلمه هو */
    payeeId: integer("payee_id").references((): AnyPgColumn => merchants.id),
    /** حساب مكرر ضُم إلى هذا. تاريخه وكشوفه باسمه، وما بقي له يخرج مع الباقي */
    mergedInto: integer("merged_into").references((): AnyPgColumn => merchants.id),
    /** من يستلم منه عادة، إذا لا متاجر له */
    pickupCourierId: uuid("pickup_courier_id").references(() => users.id),
    address: text("address"),
    goodsType: text("goods_type"),
    allowOpen: boolean("allow_open").notNull().default(false),
    /** يأخذ الزبون قسماً ويعيد الباقي، بعد موافقة على المبلغ */
    allowPartial: boolean("allow_partial").notNull().default(true),
    /** إلى من يخرج ماله. يسجلها صاحب الحساب من تطبيقه */
    payoutMethod: text("payout_method", { enum: PAYOUT_METHODS }).notNull().default("at_branch"),
    payoutReceivers: text("payout_receivers").array().notNull().default(sql`'{}'`),
    /** تغيرت قبل قليل، فلا يخرج مال قبل هذا الوقت */
    payoutsHeldUntil: instant("payouts_held_until"),
    /** بدأ تفعيل حساب صاحبه ولم توافق عليه الإدارة: يسجل الشحنات فقط، ولا يخرج ماله */
    ownerHeldAt: instant("owner_held_at"),
    isActive: boolean("is_active").notNull().default(true),
    stopReason: text("stop_reason"),
    /** لماذا نثق به. null ليس من الموثوقين */
    trustReason: text("trust_reason"),
    /** لماذا لا يتصل موظف المتابعة بأحد عن شحناته. null تتابَع كغيرها */
    noFollowUpReason: text("no_follow_up_reason"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("merchants_branch_idx").on(t.branchId),
    index("merchants_payee_idx").on(t.payeeId).where(sql`${t.payeeId} is not null`),
    index("merchants_partner_idx").on(t.partnerId).where(sql`${t.partnerId} is not null`),
    index("merchants_merged_idx").on(t.mergedInto).where(sql`${t.mergedInto} is not null`),
    check(
      "merchants_merged_is_closed",
      sql`${t.mergedInto} is null
        or (not ${t.isActive} and ${t.payeeId} is not distinct from ${t.mergedInto})`,
    ),
    check("merchants_trusted_is_active", sql`${t.trustReason} is null or ${t.isActive}`),
  ],
);

export const stores = pgTable(
  "stores",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    merchantId: integer("merchant_id")
      .notNull()
      .references(() => merchants.id),
    name: text("name").notNull(),
    /** فرع المصدر لشحناته. محاسبة التاجر كلها تبقى في فرع التاجر */
    branchId: integer("branch_id")
      .notNull()
      .references(() => branches.id),
    address: text("address"),
    /** من يستلم منه عادة */
    pickupCourierId: uuid("pickup_courier_id").references(() => users.id),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("stores_branch_idx").on(t.branchId),
    uniqueIndex("stores_merchant_name").on(t.merchantId, t.name),
    // يشير إليه الاتفاق والشحنة، فلا يُنسب متجر إلى تاجر غيره
    unique("stores_id_merchant").on(t.id, t.merchantId),
  ],
);
