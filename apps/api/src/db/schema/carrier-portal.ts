/**
 * بوابة شركة توصيل: من يدخلها، وما تراه. منفصلة عن موظفينا وعن فرق التجار: لا كلمة ولا جلسة
 * تعبر من جهة إلى الأخرى، ولو كان الرقم واحداً.
 */
import {
  CARRIER_PARCEL_STATUS_CODES,
  CARRIER_USER_JOB_CODES,
  GOVERNORATE_CODES,
  PORTAL_PLACE_CODES,
  SIDE_STATE_CODES,
} from "@dahab/shared";
import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  date,
  index,
  integer,
  pgTable,
  pgView,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { carriers } from "./carriers.ts";
import { amount, createdAt, instant } from "./columns.ts";

/** مستخدم واحد لكل رقم في كل الشركات. يبدأ دعوة، ولا يُحذف بعد إيقافه */
export const carrierUsers = pgTable(
  "carrier_users",
  {
    id: uuid("id").primaryKey().default(sql`uuidv7()`),
    carrierId: integer("carrier_id")
      .notNull()
      .references(() => carriers.merchantId),
    fullName: text("full_name").notNull(),
    phone: text("phone").notNull(),
    job: text("job", { enum: CARRIER_USER_JOB_CODES }).notNull(),
    /** null حتى يختار كلمته برمز وصل هاتفه، أو تُعطى له مؤقتة */
    passwordHash: text("password_hash"),
    /** الكلمة يعرفها من أعطاها: تُبدَّل عند أول دخول، ولا تعمل بعد هذا الوقت */
    temporaryUntil: instant("temporary_until"),
    addedByName: text("added_by_name").notNull(),
    inviteEndsAt: instant("invite_ends_at"),
    joinedAt: instant("joined_at"),
    lastSeenAt: instant("last_seen_at"),
    stoppedAt: instant("stopped_at"),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("carrier_users_phone").on(t.phone).where(sql`${t.stoppedAt} is null`),
    index("carrier_users_carrier_idx").on(t.carrierId),
  ],
);

const userId = () =>
  uuid("user_id")
    .notNull()
    .references(() => carrierUsers.id, { onDelete: "cascade" });

/** أجهزة أكمل صاحبها الدخول منها برمز، فلا يُطلب منها ثانية */
export const carrierDevices = pgTable(
  "carrier_devices",
  {
    id: uuid("id").primaryKey().default(sql`uuidv7()`),
    userId: userId(),
    tokenHash: text("token_hash").notNull().unique(),
    lastUsedAt: instant("last_used_at").notNull().defaultNow(),
  },
  (t) => [index("carrier_devices_user_idx").on(t.userId)],
);

export const carrierSessions = pgTable(
  "carrier_sessions",
  {
    id: uuid("id").primaryKey().default(sql`uuidv7()`),
    userId: userId(),
    deviceId: uuid("device_id")
      .notNull()
      .references(() => carrierDevices.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    lastSeenAt: instant("last_seen_at").notNull().defaultNow(),
    expiresAt: instant("expires_at").notNull(),
  },
  (t) => [
    index("carrier_sessions_user_idx").on(t.userId),
    index("carrier_sessions_device_idx").on(t.deviceId),
  ],
);

/**
 * كل ما تقرؤه الشركة من شحناتنا، وطريقها الوحيد إليها. القاعدة تحصره بشركة من يسأل، وتخفي
 * الزبون عندما تنتهي الشحنة. تعريفه في ملف الهجرة.
 */
export const carrierPortalParcels = pgView("carrier_portal_parcels", {
  id: integer("id").notNull(),
  shipmentId: bigint("shipment_id", { mode: "number" }).notNull(),
  number: text("number").notNull(),
  status: text("status", { enum: CARRIER_PARCEL_STATUS_CODES }).notNull(),
  state: text("state", { enum: SIDE_STATE_CODES }).notNull(),
  place: text("place", { enum: PORTAL_PLACE_CODES }).notNull(),
  governorate: text("governorate", { enum: GOVERNORATE_CODES }).notNull(),
  areaName: text("area_name"),
  cod: amount("cod").notNull(),
  pieces: integer("pieces").notNull(),
  isPart: boolean("is_part").notNull(),
  wasTried: boolean("was_tried").notNull(),
  postponedTo: date("postponed_to"),
  givenAt: instant("given_at"),
  lastCode: text("last_code"),
  heardAt: instant("heard_at"),
  endedAt: instant("ended_at"),
  /** null بعد أن تنتهي، وفي قسم رجع: زبونه أخذ ما أراد */
  recipientName: text("recipient_name"),
  recipientPhone: text("recipient_phone"),
  recipientPhone2: text("recipient_phone2"),
  address: text("address"),
  description: text("description"),
  notes: text("notes"),
  allowOpen: boolean("allow_open"),
}).existing();
