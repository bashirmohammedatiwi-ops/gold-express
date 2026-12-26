/** الشركاء الاستراتيجيون: حساب تاجر يعمل نظامه باسم تجار كثيرين */
import { PARTNER_LINK_STATUSES, PARTNER_PAY_WAYS } from "@dahab/shared";
import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  index,
  integer,
  pgTable,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { createdAt, instant } from "./columns.ts";
import { merchantKeys } from "./merchant-keys.ts";
import { merchants } from "./merchants.ts";
import { users } from "./users.ts";

export const partners = pgTable("partners", {
  merchantId: integer("merchant_id")
    .primaryKey()
    .references((): AnyPgColumn => merchants.id),
  /** لمن يخرج مال التجار الذين فتح حساباتهم */
  pays: text("pays", { enum: PARTNER_PAY_WAYS }).notNull(),
  requestsPerMinute: integer("requests_per_minute").notNull(),
  createdBy: uuid("created_by")
    .notNull()
    .references(() => users.id),
  createdAt: createdAt(),
  /** لا يعمل باسم أحد بعدها. وحسابات تجاره تبقى */
  stoppedAt: instant("stopped_at"),
});

export const partnerLinks = pgTable(
  "partner_links",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    partnerId: integer("partner_id")
      .notNull()
      .references(() => partners.merchantId),
    merchantId: integer("merchant_id")
      .notNull()
      .references((): AnyPgColumn => merchants.id),
    /** رقم التاجر في نظام الشريك. إرساله مرتين لا ينشئ حسابين */
    reference: text("reference").notNull(),
    /** اسمه كما كتبه الشريك. لا نخبره بغيره قبل موافقة صاحبه */
    name: text("name").notNull(),
    status: text("status", { enum: PARTNER_LINK_STATUSES }).notNull(),
    /** ما يعمل به الشريك باسمه بعد الموافقة */
    keyId: integer("key_id")
      .unique()
      .references((): AnyPgColumn => merchantKeys.memberId),
    askedAt: createdAt(),
    decidedAt: instant("decided_at"),
  },
  (t) => [
    uniqueIndex("partner_links_reference")
      .on(t.partnerId, t.reference)
      .where(sql`${t.status} in ('waiting', 'active')`),
    uniqueIndex("partner_links_merchant")
      .on(t.partnerId, t.merchantId)
      .where(sql`${t.status} in ('waiting', 'active')`),
    index("partner_links_asked_idx").on(t.merchantId).where(sql`${t.status} = 'waiting'`),
    index("partner_links_partner_idx").on(t.partnerId, t.id),
  ],
);
