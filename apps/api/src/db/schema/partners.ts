/** الشركاء الاستراتيجيون: حساب تاجر يعمل نظامه باسم تجار كثيرين */
import {
  COMMISSION_STATUSES,
  COMMISSION_WAYS,
  PARTNER_LINK_STATUSES,
  PARTNER_PAY_WAYS,
} from "@dahab/shared";
import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  check,
  index,
  integer,
  pgTable,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { amount, createdAt, instant } from "./columns.ts";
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
    /** متى صار من تجاره. ما أُنشئ قبلها ليس للشريك فيه نصيب */
    activeFrom: instant("active_from"),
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
    // كل تسليم يسأل: هل لتاجره شريك؟
    index("partner_links_member_idx").on(t.merchantId).where(sql`${t.activeFrom} is not null`),
  ],
);

/**
 * نصيب الشريك من أجورنا، اتفاقاً بعد اتفاق. واحد سارٍ لكل شريك في أي وقت، يفرضه القيد
 * partner_commissions_no_overlap في الترحيل، لأن Drizzle لا يكتب هذا النوع من القيود
 */
export const partnerCommissions = pgTable(
  "partner_commissions",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    partnerId: integer("partner_id")
      .notNull()
      .references(() => partners.merchantId),
    way: text("way", { enum: COMMISSION_WAYS }).notNull(),
    /** دينار عن الشحنة، أو نسبة من مئة من أجرتها */
    value: amount("value").notNull(),
    status: text("status", { enum: COMMISSION_STATUSES }).notNull().default("waiting"),
    /** null قبل الموافقة يعني أنه يبدأ معها */
    startsAt: instant("starts_at"),
    endsAt: instant("ends_at"),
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
  },
  (t) => [
    index("partner_commissions_partner_idx").on(t.partnerId, t.id),
    uniqueIndex("partner_commissions_one_waiting")
      .on(t.partnerId)
      .where(sql`${t.status} = 'waiting'`),
    check(
      "partner_commissions_value",
      sql`${t.value} > 0 and (${t.way} <> 'percent' or ${t.value} <= 100)`,
    ),
    check(
      "partner_commissions_other_decides",
      sql`${t.status} = 'refused' or ${t.decidedBy} <> ${t.preparedBy}`,
    ),
    check("partner_commissions_decided", sql`(${t.status} = 'waiting') = (${t.decidedAt} is null)`),
    check("partner_commissions_starts", sql`${t.status} <> 'agreed' or ${t.startsAt} is not null`),
    check("partner_commissions_period", sql`${t.endsAt} >= ${t.startsAt}`),
  ],
);
