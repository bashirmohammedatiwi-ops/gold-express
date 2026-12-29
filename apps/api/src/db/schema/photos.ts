/** الصور: بياناتها هنا، والملفات في مجلدها خارج القاعدة */
import { sql } from "drizzle-orm";
import {
  bigint,
  check,
  index,
  integer,
  pgTable,
  smallint,
  text,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { carrierUsers } from "./carrier-portal.ts";
import { cases } from "./cases.ts";
import { createdAt, instant } from "./columns.ts";
import { merchantMembers } from "./merchant-team.ts";
import { merchants } from "./merchants.ts";
import { shipments } from "./shipments.ts";
import { tickets } from "./tickets.ts";
import { users } from "./users.ts";

export const photos = pgTable(
  "photos",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    merchantId: integer("merchant_id")
      .notNull()
      .references(() => merchants.id),
    /** من صوّرها: موظف التاجر، أو مندوبنا، أو من بوابة شركة توصيل */
    memberId: integer("member_id").references(() => merchantMembers.id),
    userId: uuid("user_id").references(() => users.id),
    carrierUserId: uuid("carrier_user_id").references(() => carrierUsers.id),
    /** اسما الملفين، ولا يعرفهما أحد خارج السيرفر */
    storedAs: text("stored_as").notNull(),
    smallAs: text("small_as").notNull(),
    /** بصمة ما أُرسل. تبقى بعد حذف الملف */
    hash: text("hash").notNull(),
    bytes: integer("bytes").notNull(),
    width: smallint("width").notNull(),
    height: smallint("height").notNull(),
    takenAt: instant("taken_at"),
    sentAt: createdAt(),
    /** انتهت مدة حفظها فحُذف ملفها */
    removedAt: instant("removed_at"),
  },
  (t) => [
    index("photos_member_idx").on(t.memberId, t.sentAt),
    index("photos_user_idx").on(t.userId, t.sentAt).where(sql`${t.userId} is not null`),
    check(
      "photos_one_sender",
      sql`num_nonnulls(${t.memberId}, ${t.userId}, ${t.carrierUserId}) = 1`,
    ),
    // هل وصل الملف نفسه من التاجر نفسه من قبل
    index("photos_hash_idx").on(t.merchantId, t.hash),
    index("photos_kept_idx").on(t.sentAt).where(sql`${t.removedAt} is null`),
  ],
);

/** الصورة الواحدة قد تخص التذكرة وقضيتها معاً، بلا نسخ الملف */
export const photoLinks = pgTable(
  "photo_links",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    photoId: integer("photo_id")
      .notNull()
      .references(() => photos.id),
    ticketId: integer("ticket_id").references(() => tickets.id),
    caseId: integer("case_id").references(() => cases.id),
  },
  (t) => [
    unique("photo_links_ticket").on(t.ticketId, t.photoId),
    unique("photo_links_case").on(t.caseId, t.photoId),
    index("photo_links_photo_idx").on(t.photoId),
    check("photo_links_one", sql`num_nonnulls(${t.ticketId}, ${t.caseId}) = 1`),
  ],
);

/** ما صوّره التاجر من الطرد قبل أن يسلّمه لنا */
export const parcelPhotos = pgTable(
  "parcel_photos",
  {
    photoId: integer("photo_id")
      .primaryKey()
      .references(() => photos.id),
    shipmentId: bigint("shipment_id", { mode: "number" })
      .notNull()
      .references(() => shipments.id),
  },
  (t) => [index("parcel_photos_shipment_idx").on(t.shipmentId)],
);

/**
 * ما صوّره المندوب عند الزبون. السطر يصل مع النتيجة، والملف بعده عندما يسمح الاتصال،
 * فلا تنتظر النتيجة ومالها رفع صورة.
 */
export const shipmentPhotos = pgTable(
  "shipment_photos",
  {
    /** رقم الهاتف لها */
    id: uuid("id").primaryKey(),
    shipmentId: bigint("shipment_id", { mode: "number" })
      .notNull()
      .references(() => shipments.id),
    /** null لصورة شركة التوصيل: من صوّرها مكتوب في الصورة نفسها */
    courierId: uuid("courier_id").references(() => users.id),
    photoId: integer("photo_id").references(() => photos.id),
    createdAt: createdAt(),
  },
  (t) => [
    index("shipment_photos_shipment_idx").on(t.shipmentId),
    uniqueIndex("shipment_photos_photo_idx").on(t.photoId),
    index("shipment_photos_awaited_idx").on(t.createdAt).where(sql`${t.photoId} is null`),
    check(
      "shipment_photos_has_sender",
      sql`${t.courierId} is not null or ${t.photoId} is not null`,
    ),
  ],
);
