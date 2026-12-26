/** ملف شحنات رفعه التاجر، وأسطره. تبقى أياماً ليصحح المرفوض، ثم تُحذف لأن فيها هواتف زبائن */
import type { UploadColumns, UploadedShipment } from "@dahab/shared";
import {
  boolean,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
} from "drizzle-orm/pg-core";
import { instant } from "./columns.ts";
import { merchantMembers } from "./merchant-team.ts";
import { stores } from "./merchants.ts";

export const shipmentUploads = pgTable(
  "shipment_uploads",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    merchantId: integer("merchant_id").notNull(),
    memberId: integer("member_id").notNull(),
    storeId: integer("store_id").references(() => stores.id),
    name: text("name").notNull(),
    headers: jsonb("headers").$type<string[]>().notNull(),
    columns: jsonb("columns").$type<UploadColumns>().notNull(),
    inThousands: boolean("in_thousands").notNull().default(false),
    createdAt: instant("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("shipment_uploads_merchant_idx").on(t.merchantId, t.createdAt),
    index("shipment_uploads_age_idx").on(t.createdAt),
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
