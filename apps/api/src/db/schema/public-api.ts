/** واجهة الربط: ما وصل من أنظمة التجار، وما تعلمناه من كتابتها */
import { type ApiShipment, type ApiShipmentPage, GOVERNORATE_CODES } from "@dahab/shared";
import { sql } from "drizzle-orm";
import {
  bigint,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { createdAt, instant } from "./columns.ts";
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

/** ما يُحفظ من الشحنة التجريبية. والباقي يُحسب عند القراءة */
export type TestSaved = Omit<
  ApiShipment,
  | ("number" | "warnings" | "tracking_url" | "label_url")
  | ("courier" | "delivery_photo_url" | "order")
> & {
  /** يغيب عما أُنشئ قبل الطلبات في عدة طرود */
  order?: ApiShipment["order"];
};

/** شحنة المفتاح التجريبي كما يقرؤها صاحبه. ليست في جدول الشحنات، فلا يراها قسم آخر */
export const testShipments = pgTable(
  "test_shipments",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    merchantId: integer("merchant_id")
      .notNull()
      .references(() => merchants.id),
    /** متجر حقيقي، أو من test_stores */
    storeId: integer("store_id"),
    number: text("number").notNull().unique(),
    reference: text("reference").notNull(),
    shipment: jsonb("shipment").$type<TestSaved>().notNull(),
    timeline: jsonb("timeline").$type<ApiShipmentPage["timeline"]>().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("test_shipments_reference").on(
      t.merchantId,
      sql`coalesce(${t.storeId}, 0)`,
      t.reference,
      // طرود الطلب الواحد برقم واحد
      sql`coalesce((${t.shipment} -> 'order' ->> 'parcel')::int, 1)`,
    ),
    index("test_shipments_at_idx").on(t.createdAt),
  ],
);

/** أرقامها فوق كل رقم حقيقي، فلا يختلط اثنان */
export const TEST_STORES_FROM = 900_000_001;
/** متجر أضافه المفتاح التجريبي. لا يعرفه عملنا، ويُحذف مع شحناته بعد شهر */
export const testStores = pgTable(
  "test_stores",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity({ startWith: TEST_STORES_FROM }),
    merchantId: integer("merchant_id")
      .notNull()
      .references(() => merchants.id),
    name: text("name").notNull(),
    address: text("address"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("test_stores_name").on(t.merchantId, t.name)],
);
