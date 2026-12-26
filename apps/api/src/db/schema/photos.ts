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
} from "drizzle-orm/pg-core";
import { cases } from "./cases.ts";
import { createdAt, instant } from "./columns.ts";
import { merchantMembers } from "./merchant-team.ts";
import { merchants } from "./merchants.ts";
import { tickets } from "./tickets.ts";

export const photos = pgTable(
  "photos",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    merchantId: integer("merchant_id")
      .notNull()
      .references(() => merchants.id),
    memberId: integer("member_id")
      .notNull()
      .references(() => merchantMembers.id),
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
