/** ما نخبر به أنظمة التجار، وأين نرسله، وما وصل منه */
import { API_EVENT_TYPES, DELIVERY_STATUSES, KEY_MODES, MEMBER_POWERS } from "@dahab/shared";
import { sql } from "drizzle-orm";
import {
  bigint,
  customType,
  index,
  integer,
  jsonb,
  pgTable,
  smallint,
  text,
} from "drizzle-orm/pg-core";
import { createdAt, instant } from "./columns.ts";
import { merchantKeys } from "./merchant-keys.ts";
import { merchants, stores } from "./merchants.ts";

/** رقم المعاملة التي كتبت الصف. الرقم المتسلسل قد يسبق صفاً لم يُحفظ بعد، فيفوت من يقرأ بعده */
const transactionId = customType<{ data: string }>({ dataType: () => "xid8" });

/** تكتبها دالة القاعدة tell_merchant وحدها، ولمن عنده مفتاح يعمل فقط */
export const apiEvents = pgTable(
  "api_events",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    xact: transactionId("xact").notNull().default(sql`pg_current_xact_id()`),
    at: createdAt(),
    merchantId: integer("merchant_id")
      .notNull()
      .references(() => merchants.id),
    storeId: integer("store_id").references(() => stores.id),
    mode: text("mode", { enum: KEY_MODES }).notNull(),
    type: text("type", { enum: API_EVENT_TYPES }).notNull(),
    data: jsonb("data").$type<Record<string, unknown>>().notNull(),
  },
  (t) => [
    index("api_events_read_idx").on(t.merchantId, t.xact, t.id),
    index("api_events_at_idx").on(t.at),
  ],
);

/** عنوان واحد لكل مفتاح، ويصله ما يراه المفتاح وحده */
export const webhooks = pgTable("webhooks", {
  keyId: integer("key_id")
    .primaryKey()
    .references(() => merchantKeys.memberId),
  url: text("url").notNull(),
  /** سر التوقيع، مشفراً. نوقع به فلا تكفي بصمته */
  secret: text("secret").notNull(),
  /** السر الذي قبله، نوقع به أيضاً حتى ينتهي وقته */
  oldSecret: text("old_secret"),
  oldEndsAt: instant("old_ends_at"),
  /** صلاحيات المفتاح، ولا تتغير بعد إنشائه */
  powers: text("powers", { enum: MEMBER_POWERS }).array().notNull(),
  /** آخر حدث وُزّع إلى هذا العنوان */
  cursorXact: transactionId("cursor_xact").notNull(),
  cursorId: bigint("cursor_id", { mode: "number" }).notNull().default(0),
  lastOkAt: instant("last_ok_at"),
  /** كم إرسالاً فشل على التوالي، ومتى بدأ */
  failures: integer("failures").notNull().default(0),
  failingSince: instant("failing_since"),
  /** عطل في السيرفر كله: لا نسأله قبل هذا الوقت */
  waitUntil: instant("wait_until"),
  /** طال العطل فتوقف الإرسال */
  pausedAt: instant("paused_at"),
  createdAt: createdAt(),
});

export const webhookDeliveries = pgTable(
  "webhook_deliveries",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    keyId: integer("key_id")
      .notNull()
      .references(() => webhooks.keyId, { onDelete: "cascade" }),
    eventId: bigint("event_id", { mode: "number" })
      .notNull()
      .references(() => apiEvents.id, { onDelete: "cascade" }),
    /** عمّ يخبر: رقم الشحنة، أو رقم الكشف. أحداث الشيء الواحد تصل بترتيبها */
    subject: text("subject"),
    status: text("status", { enum: DELIVERY_STATUSES }).notNull().default("waiting"),
    attempts: smallint("attempts").notNull().default(0),
    nextAt: instant("next_at").notNull().defaultNow(),
    sentAt: instant("sent_at"),
    /** جواب سيرفر التاجر في آخر محاولة، أو سبب عدم الوصول إليه */
    httpStatus: smallint("http_status"),
    error: text("error"),
    ms: integer("ms"),
  },
  (t) => [
    index("webhook_deliveries_due_idx")
      .on(t.keyId, t.nextAt, t.id)
      .where(sql`${t.status} = 'waiting'`),
    index("webhook_deliveries_order_idx")
      .on(t.keyId, t.subject, t.id)
      .where(sql`${t.status} = 'waiting' and ${t.error} is null`),
    index("webhook_deliveries_log_idx").on(t.keyId, t.id),
    index("webhook_deliveries_event_idx").on(t.eventId),
  ],
);
