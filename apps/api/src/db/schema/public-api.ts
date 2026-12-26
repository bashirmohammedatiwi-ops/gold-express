/** واجهة الربط: ما وصل من أنظمة التجار، وما تعلمناه من كتابتها */
import { GOVERNORATE_CODES } from "@dahab/shared";
import { bigint, index, integer, pgTable, primaryKey, text } from "drizzle-orm/pg-core";
import { instant } from "./columns.ts";
import { merchantKeys } from "./merchant-keys.ts";
import { areas, merchants } from "./merchants.ts";

/** اسم كتبه نظام التاجر، والمنطقة التي اختارها له موظفنا */
export const merchantAreaNames = pgTable(
  "merchant_area_names",
  {
    merchantId: integer("merchant_id")
      .notNull()
      .references(() => merchants.id),
    governorate: text("governorate", { enum: GOVERNORATE_CODES }).notNull(),
    /** بعد توحيد كتابته */
    written: text("written").notNull(),
    areaId: integer("area_id")
      .notNull()
      .references(() => areas.id),
  },
  (t) => [primaryKey({ columns: [t.merchantId, t.governorate, t.written] })],
);

/** سجل ما أرسله المفتاح ونتيجته، ليعرف المبرمج ما حدث. بلا نص الطلب، ففيه بيانات زبائن */
export const apiRequests = pgTable(
  "api_requests",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    keyId: integer("key_id")
      .notNull()
      .references(() => merchantKeys.memberId),
    at: instant("at").notNull().defaultNow(),
    method: text("method").notNull(),
    path: text("path").notNull(),
    status: integer("status").notNull(),
    /** رمز الخطأ، إن رُفض */
    code: text("code"),
    /** رقم الطلب والشحنة، والهاتف مخفي جزئياً */
    note: text("note"),
    ms: integer("ms").notNull(),
  },
  (t) => [index("api_requests_key_idx").on(t.keyId, t.id), index("api_requests_at_idx").on(t.at)],
);
