/** تفعيل حساب صاحب التاجر بحضوره في الفرع، وموافقة الإدارة العامة بعد أن تتصل به */
import { PAYOUT_METHODS } from "@dahab/shared";
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  pgTable,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { instant } from "./columns.ts";
import { merchants } from "./merchants.ts";
import { photos } from "./photos.ts";
import { users } from "./users.ts";

export const merchantActivations = pgTable(
  "merchant_activations",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    merchantId: integer("merchant_id")
      .notNull()
      .references(() => merchants.id),
    /** الرقم الذي يدخل به، والمسجل في عقده قبله. نتصل بالثاني */
    phone: text("phone").notNull(),
    contractPhone: text("contract_phone").notNull(),
    startedBy: uuid("started_by")
      .notNull()
      .references(() => users.id),
    startedByName: text("started_by_name").notNull(),
    startedAt: instant("started_at").notNull().defaultNow(),
    /** ربط تطبيق المصادقة */
    setUpAt: instant("set_up_at"),
    /** ورقة وقّعها. بصمتها تمنع أن تثبت صورة واحدة توقيعين */
    photoId: integer("photo_id").references(() => photos.id),
    photoHash: text("photo_hash").unique(),
    sentBy: uuid("sent_by").references(() => users.id),
    sentAt: instant("sent_at"),
    /** اتصلنا به ولم يرد: كم مرة، ومتى آخرها */
    tries: integer("tries").notNull().default(0),
    triedAt: instant("tried_at"),
    isApproved: boolean("is_approved"),
    note: text("note"),
    decidedBy: uuid("decided_by").references(() => users.id),
    decidedByName: text("decided_by_name"),
    decidedAt: instant("decided_at"),
  },
  (t) => [
    index("merchant_activations_merchant_idx").on(t.merchantId),
    uniqueIndex("merchant_activations_one_open")
      .on(t.merchantId)
      .where(sql`${t.decidedAt} is null`),
    index("merchant_activations_waiting_idx")
      .on(t.sentAt)
      .where(sql`${t.decidedAt} is null and ${t.sentAt} is not null`),
    index("merchant_activations_photo_idx").on(t.photoId),
    check(
      "merchant_activations_approved_whole",
      sql`${t.isApproved} is not true or (${t.setUpAt} is not null and ${t.photoId} is not null)`,
    ),
    check(
      "merchant_activations_decided",
      sql`(${t.decidedAt} is null) = (${t.isApproved} is null)`,
    ),
  ],
);

/** من يستلم مال التاجر: طلبه صاحب الحساب برمزه، ولا يسري قبل أن نتصل به */
export const payeeRequests = pgTable(
  "payee_requests",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    merchantId: integer("merchant_id")
      .notNull()
      .references(() => merchants.id),
    method: text("method", { enum: PAYOUT_METHODS }).notNull(),
    receivers: text("receivers").array().notNull(),
    askedByName: text("asked_by_name").notNull(),
    askedAt: instant("asked_at").notNull().defaultNow(),
    /** اتصلنا به ولم يرد: كم مرة، ومتى آخرها */
    tries: integer("tries").notNull().default(0),
    triedAt: instant("tried_at"),
    isApproved: boolean("is_approved"),
    note: text("note"),
    decidedBy: uuid("decided_by").references(() => users.id),
    decidedByName: text("decided_by_name"),
    decidedAt: instant("decided_at"),
  },
  (t) => [
    index("payee_requests_merchant_idx").on(t.merchantId),
    uniqueIndex("payee_requests_one_open").on(t.merchantId).where(sql`${t.decidedAt} is null`),
    check("payee_requests_decided", sql`(${t.decidedAt} is null) = (${t.isApproved} is null)`),
  ],
);
