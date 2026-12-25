/** ما يخص تاجراً من الأسعار ويحتاج موافقة: الاتفاقات، وربطه بقائمة */
import { AGREEMENT_STATUSES, type AgreementImpact, GOVERNORATE_CODES } from "@dahab/shared";
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { amount, createdAt, instant } from "./columns.ts";
import { areas, merchants, stores } from "./merchants.ts";
import { branches } from "./organization.ts";
import { priceLists } from "./prices.ts";
import { users } from "./users.ts";

/**
 * اتفاق سارٍ واحد لكل تاجر وواحد لكل متجر في أي وقت. يفرضه القيد agreements_no_overlap في
 * ترحيل الدوال، لأن Drizzle لا يكتب هذا النوع من القيود.
 */
export const agreements = pgTable(
  "agreements",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    merchantId: integer("merchant_id")
      .notNull()
      .references(() => merchants.id),
    /** null يشمل كل متاجر التاجر */
    storeId: integer("store_id"),
    status: text("status", { enum: AGREEMENT_STATUSES }).notNull().default("pending"),
    /** null قبل الموافقة يعني أنه يبدأ معها */
    startsAt: instant("starts_at"),
    endsAt: instant("ends_at"),
    /** null تبقى على القاعدة العامة */
    returnFee: amount("return_fee"),
    reason: text("reason").notNull(),
    preparedBy: uuid("prepared_by")
      .notNull()
      .references(() => users.id),
    /** نسخة من الاسم، لأن الفرع لا يرى موظفي الإدارة العامة */
    preparedByName: text("prepared_by_name").notNull(),
    preparedAt: createdAt(),
    decidedBy: uuid("decided_by").references(() => users.id),
    decidedByName: text("decided_by_name"),
    decidedAt: instant("decided_at"),
    decisionNote: text("decision_note"),
    /** الأثر كما رآه من قرر */
    impact: jsonb("impact").$type<AgreementImpact>(),
  },
  (t) => [
    foreignKey({
      name: "agreements_store_of_merchant",
      columns: [t.storeId, t.merchantId],
      foreignColumns: [stores.id, stores.merchantId],
    }),
    index("agreements_merchant_idx").on(t.merchantId, t.status),
    index("agreements_pending_idx").on(t.id).where(sql`${t.status} = 'pending'`),
    check(
      "agreements_other_decides",
      sql`${t.status} = 'rejected' or ${t.decidedBy} <> ${t.preparedBy}`,
    ),
    check("agreements_decided", sql`(${t.status} = 'pending') = (${t.decidedAt} is null)`),
    check("agreements_starts", sql`${t.status} <> 'agreed' or ${t.startsAt} is not null`),
    check("agreements_return_fee_positive", sql`${t.returnFee} >= 0`),
    check("agreements_period", sql`${t.endsAt} >= ${t.startsAt}`),
  ],
);

/** سعر من فرع أو من كل الفروع، إلى منطقة أو محافظة أو كل الوجهات */
export const agreementRates = pgTable(
  "agreement_rates",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    agreementId: integer("agreement_id")
      .notNull()
      .references(() => agreements.id),
    /** null من كل الفروع */
    originBranchId: integer("origin_branch_id").references(() => branches.id),
    areaId: integer("area_id").references(() => areas.id),
    governorate: text("governorate", { enum: GOVERNORATE_CODES }),
    isCenter: boolean("is_center"),
    fee: amount("fee").notNull(),
  },
  (t) => [
    unique("agreement_rates_target")
      .on(t.agreementId, t.originBranchId, t.areaId, t.governorate, t.isCenter)
      .nullsNotDistinct(),
    check("agreement_rates_fee_positive", sql`${t.fee} > 0`),
    check(
      "agreement_rates_one_target",
      sql`(${t.areaId} is null or ${t.governorate} is null)
        and (${t.isCenter} is null or ${t.governorate} is not null)`,
    ),
  ],
);

/** طلب ربط تاجر بقائمة أسعار. القائمة الرخيصة خصم كأي اتفاق، فلا يقررها شخص واحد */
export const priceListLinks = pgTable(
  "price_list_links",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    merchantId: integer("merchant_id")
      .notNull()
      .references(() => merchants.id),
    /** null رجوع إلى السعر العام */
    priceListId: integer("price_list_id").references(() => priceLists.id),
    status: text("status", { enum: ["pending", "approved", "rejected"] })
      .notNull()
      .default("pending"),
    reason: text("reason").notNull(),
    preparedBy: uuid("prepared_by")
      .notNull()
      .references(() => users.id),
    preparedByName: text("prepared_by_name").notNull(),
    preparedAt: createdAt(),
    decidedBy: uuid("decided_by").references(() => users.id),
    decidedAt: instant("decided_at"),
    decisionNote: text("decision_note"),
  },
  (t) => [
    uniqueIndex("price_list_links_one_pending")
      .on(t.merchantId)
      .where(sql`${t.status} = 'pending'`),
    check(
      "price_list_links_other_decides",
      sql`${t.status} = 'rejected' or ${t.decidedBy} <> ${t.preparedBy}`,
    ),
    check("price_list_links_decided", sql`(${t.status} = 'pending') = (${t.decidedAt} is null)`),
  ],
);
