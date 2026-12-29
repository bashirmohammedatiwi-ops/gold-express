/**
 * ملف شحنات رفعه التاجر أو موظفنا عنه، وأسطره. تبقى أياماً ليُصحَّح المرفوض، ثم تُحذف لأن فيها
 * هواتف زبائن، ويبقى من الملف اسمه وأعداده في السجل
 */
import type { UploadColumns, UploadedShipment, UploadFixes, UploadSummary } from "@dahab/shared";
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  uuid,
} from "drizzle-orm/pg-core";
import { instant } from "./columns.ts";
import { merchantMembers } from "./merchant-team.ts";
import { merchants, stores } from "./merchants.ts";
import { branches } from "./organization.ts";
import { users } from "./users.ts";

/** ما بقي من الملف بعد حذف أسطره */
export type UploadCounts = Pick<
  UploadSummary,
  "rows" | "ready" | "doubtful" | "refused" | "created"
>;

export const shipmentUploads = pgTable(
  "shipment_uploads",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    merchantId: integer("merchant_id")
      .notNull()
      .references(() => merchants.id),
    /** أحدهما: موظف التاجر، أو موظفنا */
    memberId: integer("member_id"),
    userId: uuid("user_id").references(() => users.id),
    userName: text("user_name"),
    storeId: integer("store_id").references(() => stores.id),
    /** الفرع الذي تخرج منه شحناته */
    branchId: integer("branch_id")
      .notNull()
      .references(() => branches.id),
    name: text("name").notNull(),
    headers: jsonb("headers").$type<string[]>().notNull(),
    columns: jsonb("columns").$type<UploadColumns>().notNull(),
    inThousands: boolean("in_thousands").notNull().default(false),
    createdAt: instant("created_at").notNull().defaultNow(),
    /** حُذفت أسطره، وهذه أعدادها */
    counts: jsonb("counts").$type<UploadCounts>(),
  },
  (t) => [
    index("shipment_uploads_merchant_idx").on(t.merchantId, t.createdAt),
    index("shipment_uploads_branch_idx").on(t.branchId, t.id),
    index("shipment_uploads_kept_idx").on(t.createdAt).where(sql`${t.counts} is null`),
    check("shipment_uploads_one_sender", sql`num_nonnulls(${t.memberId}, ${t.userId}) = 1`),
    check("shipment_uploads_user_named", sql`(${t.userId} is null) = (${t.userName} is null)`),
    foreignKey({
      name: "shipment_uploads_member",
      columns: [t.memberId, t.merchantId],
      foreignColumns: [merchantMembers.id, merchantMembers.merchantId],
    }),
  ],
);

/** السطر كما قُرئ، ومنطقته إذا عرفناها */
export type UploadedFields = Omit<UploadedShipment, "area"> & {
  areaId: number | null;
  areaText: string | null;
};

export const shipmentUploadRows = pgTable(
  "shipment_upload_rows",
  {
    uploadId: integer("upload_id")
      .notNull()
      .references(() => shipmentUploads.id, { onDelete: "cascade" }),
    /** رقم السطر في ملفه */
    line: integer("line").notNull(),
    cells: jsonb("cells").$type<string[]>().notNull(),
    /** ما كُتب على الشاشة بدل خاناته */
    fixes: jsonb("fixes").$type<UploadFixes>(),
    fields: jsonb("fields").$type<UploadedFields>(),
    problem: text("problem"),
    doubt: text("doubt"),
    /** سُئل عن شكه وقال أنشئها، فلا يُسأل مرة ثانية */
    isApproved: boolean("is_approved").notNull().default(false),
    /** رقم الشحنة بعد إنشائها. يُكتب معها، فلا يُنشأ السطر مرتين */
    number: text("number"),
  },
  (t) => [primaryKey({ columns: [t.uploadId, t.line] })],
);
