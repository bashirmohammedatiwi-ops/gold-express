/** كل ملف نزّله أو طلبه أحد: يُحسب منه حد اليوم، ويُجهَّز منه الكبير، ويقرؤه المدقق */
import { EXPORT_FORMATS, EXPORT_STATE_CODES, SCOPES } from "@dahab/shared";
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  uuid,
} from "drizzle-orm/pg-core";
import { coverId } from "./branch-covers.ts";
import { createdAt, instant } from "./columns.ts";
import { branches, regions } from "./organization.ts";
import { users } from "./users.ts";

export const exportFiles = pgTable(
  "export_files",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    userName: text("user_name").notNull(),
    /** مكان صاحبه وقت الطلب. إذا انتقل لا يفتح ملفاً من مكانه السابق */
    regionId: integer("region_id").references(() => regions.id),
    branchId: integer("branch_id").references(() => branches.id),
    coverId: coverId(),
    /** اسم التعريف في السيرفر، وبه وبالاستعلام يُعاد تجهيز الملف نفسه */
    name: text("name").notNull(),
    query: jsonb("query").$type<Record<string, unknown>>().notNull(),
    format: text("format", { enum: EXPORT_FORMATS }).notNull(),
    title: text("title").notNull(),
    filters: text("filters").notNull(),
    state: text("state", { enum: EXPORT_STATE_CODES }).notNull(),
    rows: integer("rows"),
    /** قائمة فيها بيانات زبائن، فتدخل في حد اليوم */
    isCounted: boolean("is_counted").notNull(),
    hasPhones: boolean("has_phones").notNull(),
    /** يستحق نظر المدقق */
    isNotable: boolean("is_notable").notNull().default(false),
    reason: text("reason"),
    /** أقل نطاق يوافق على تجاوز الحد */
    approverScope: text("approver_scope", { enum: SCOPES }).notNull(),
    askedAt: instant("asked_at"),
    decidedBy: uuid("decided_by").references(() => users.id),
    decidedByName: text("decided_by_name"),
    decidedAt: instant("decided_at"),
    answer: text("answer"),
    /** من بدأ تجهيزه ثم توقف سيرفره يعود إلى الدور */
    startedAt: instant("started_at"),
    attempts: integer("attempts").notNull().default(0),
    storedAs: text("stored_as"),
    fileName: text("file_name"),
    expiresAt: instant("expires_at"),
    createdAt: createdAt(),
  },
  (t) => [
    index("export_files_user_idx").on(t.userId, t.id),
    index("export_files_branch_idx").on(t.branchId, t.id),
    index("export_files_notable_idx").on(t.id).where(sql`${t.isNotable}`),
    index("export_files_queue_idx").on(t.id).where(sql`${t.state} = 'preparing'`),
    index("export_files_asked_idx").on(t.id).where(sql`${t.state} = 'asked'`),
    check("export_files_other_decides", sql`${t.decidedBy} <> ${t.userId}`),
    check("export_files_ready", sql`${t.state} <> 'ready' or ${t.storedAs} is not null`),
  ],
);

/** مستند رسمي خرج من قبل. ما يخرج بعده مكتوب عليه «نسخة» */
export const issuedDocuments = pgTable(
  "issued_documents",
  {
    name: text("name").notNull(),
    key: text("key").notNull(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.name, t.key] })],
);
