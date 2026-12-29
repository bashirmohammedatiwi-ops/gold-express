/** رسائل الهاتف: نصوصها، وما ينتظر الخروج وما خرج، ومن أوقفها. وإعلان الإدارة للتجار */
import {
  ANNOUNCEMENT_STATUS_CODES,
  AUDIENCE_CODES,
  MESSAGE_MOMENTS,
  MESSAGE_REASON_CODES,
  MESSAGE_STATUS_CODES,
  STOPPER_CODES,
} from "@dahab/shared";
import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { instant } from "./columns.ts";
import { merchants } from "./merchants.ts";
import { branches, regions } from "./organization.ts";
import { shipments } from "./shipments.ts";
import { users } from "./users.ts";

/** ما غيّرته الإدارة من النصوص. حال بلا صف هنا لها نصها الأولي */
export const messageTemplates = pgTable("message_templates", {
  moment: text("moment", { enum: MESSAGE_MOMENTS }).primaryKey(),
  text: text("text").notNull(),
  isOn: boolean("is_on").notNull(),
  updatedBy: uuid("updated_by")
    .notNull()
    .references(() => users.id),
  updatedByName: text("updated_by_name").notNull(),
  updatedAt: instant("updated_at").notNull().defaultNow(),
});

export const announcements = pgTable(
  "announcements",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    title: text("title").notNull(),
    text: text("text").notNull(),
    /** كلاهما فارغ للشركة كلها. ومن أعدّه في فرعه أو إقليمه فهو لتجاره وحدهم */
    regionId: integer("region_id").references(() => regions.id),
    branchId: integer("branch_id").references(() => branches.id),
    audience: text("audience", { enum: AUDIENCE_CODES }).notNull(),
    /** تجار بأسمائهم بدل الفئة. فارغة: كل الفئة */
    merchantIds: integer("merchant_ids").array().notNull().default(sql`'{}'`),
    byPhone: boolean("by_phone").notNull(),
    status: text("status", { enum: ANNOUNCEMENT_STATUS_CODES }).notNull().default("waiting"),
    preparedBy: uuid("prepared_by")
      .notNull()
      .references(() => users.id),
    preparedByName: text("prepared_by_name").notNull(),
    preparedAt: instant("prepared_at").notNull().defaultNow(),
    decidedBy: uuid("decided_by").references(() => users.id),
    decidedByName: text("decided_by_name"),
    decidedAt: instant("decided_at"),
    note: text("note"),
    /** من وصلهم لحظة الموافقة */
    merchants: integer("merchants"),
    people: integer("people"),
    phones: integer("phones"),
  },
  (t) => [
    check("announcements_one_place", sql`num_nonnulls(${t.regionId}, ${t.branchId}) <= 1`),
    check(
      "announcements_other_decides",
      sql`${t.status} = 'refused' or ${t.decidedBy} <> ${t.preparedBy}`,
    ),
    check("announcements_decided", sql`(${t.status} = 'waiting') = (${t.decidedAt} is null)`),
    index("announcements_waiting_idx").on(t.id).where(sql`${t.status} = 'waiting'`),
  ],
);

export const phoneMessages = pgTable(
  "phone_messages",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    moment: text("moment", { enum: MESSAGE_MOMENTS }),
    shipmentId: bigint("shipment_id", { mode: "number" }).references(() => shipments.id),
    announcementId: integer("announcement_id").references(() => announcements.id),
    merchantId: integer("merchant_id").references(() => merchants.id),
    /** من يُسأل عنها، ومفتاحه يوقفها: الفرع الذي فيه الشحنة، أو فرع التاجر */
    branchId: integer("branch_id")
      .notNull()
      .references(() => branches.id),
    phone: text("phone").notNull(),
    text: text("text").notNull(),
    parts: integer("parts").notNull(),
    /** الحال نفسها في اليوم نفسه رسالة واحدة، ولو خرجت الشحنة مرتين */
    day: date("day").notNull().default(sql`(now() at time zone 'Asia/Baghdad')::date`),
    status: text("status", { enum: MESSAGE_STATUS_CODES }).notNull().default("waiting"),
    reason: text("reason", { enum: MESSAGE_REASON_CODES }),
    attempts: integer("attempts").notNull().default(0),
    nextAt: instant("next_at").notNull().defaultNow(),
    /** متى أخذها السيرفر ليرسلها، ثم متى خرجت */
    sentAt: instant("sent_at"),
    createdAt: instant("created_at").notNull().defaultNow(),
  },
  (t) => [
    check(
      "phone_messages_about_one",
      sql`num_nonnulls(${t.shipmentId}, ${t.announcementId}) = 1
        and (${t.moment} is null) = (${t.shipmentId} is null)
        and (${t.merchantId} is null) = (${t.announcementId} is null)`,
    ),
    check(
      "phone_messages_reason",
      sql`${t.status} not in ('failed', 'skipped') or ${t.reason} is not null`,
    ),
    uniqueIndex("phone_messages_once").on(t.shipmentId, t.moment, t.day),
    uniqueIndex("phone_messages_announcement").on(t.announcementId, t.merchantId),
    index("phone_messages_branch_idx").on(t.branchId, t.id),
    index("phone_messages_phone_idx").on(t.phone, t.id),
    index("phone_messages_due_idx").on(t.nextAt).where(sql`${t.status} = 'waiting'`),
    index("phone_messages_open_idx").on(t.shipmentId).where(sql`${t.status} = 'waiting'`),
    index("phone_messages_sending_idx").on(t.sentAt).where(sql`${t.status} = 'sending'`),
    index("phone_messages_failed_idx").on(t.branchId, t.id).where(sql`${t.status} = 'failed'`),
  ],
);

/** أرقام لا نرسل إليها. رمز الدخول ليس منها: يطلبه صاحبه بنفسه */
export const messageStops = pgTable(
  "message_stops",
  {
    phone: text("phone").primaryKey(),
    by: text("by", { enum: STOPPER_CODES }).notNull(),
    userId: uuid("user_id").references(() => users.id),
    userName: text("user_name"),
    at: instant("at").notNull().defaultNow(),
  },
  (t) => [
    check("message_stops_staff_named", sql`(${t.by} = 'staff') = (${t.userId} is not null)`),
    index("message_stops_at_idx").on(t.at),
  ],
);

/** عدد ما خرج في كل يوم. يبقى بعد حذف السجل، وبه تُراجع فاتورة شركة الرسائل */
export const messageDays = pgTable(
  "message_days",
  {
    day: date("day").notNull(),
    branchId: integer("branch_id")
      .notNull()
      .references(() => branches.id),
    sent: integer("sent").notNull().default(0),
    parts: integer("parts").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.day, t.branchId] })],
);
