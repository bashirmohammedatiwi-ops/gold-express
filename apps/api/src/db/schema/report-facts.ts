/** ما تقرأ منه التقارير وحدها: كيف دخلت كل شحنة النظام، ونتائج زيارات كل مندوب يوماً بيوم */
import {
  DIRECTIONS,
  ENTRY_SOURCES,
  GOVERNORATE_CODES,
  HOLDER_TYPES,
  PICKUP_MISS_CODES,
  STATUSES,
} from "@dahab/shared";
import { sql } from "drizzle-orm";
import {
  bigint,
  date,
  index,
  integer,
  pgTable,
  pgView,
  primaryKey,
  text,
  uuid,
} from "drizzle-orm/pg-core";
import { instant } from "./columns.ts";
import { pickups } from "./handovers.ts";
import { merchants } from "./merchants.ts";
import { branches } from "./organization.ts";
import { shipments } from "./shipments.ts";
import { users } from "./users.ts";

/**
 * من أين دخلت الشحنة ومن كتبها. تكتبه القاعدة من حدث الإنشاء (ملف الهجرة)، ولا يتغير بعده.
 * فيه التاجر وفرع المصدر لأنهما لا يتغيران أيضاً، فيُجمع شهر كامل من فهرسه وحده.
 */
export const shipmentEntries = pgTable(
  "shipment_entries",
  {
    shipmentId: bigint("shipment_id", { mode: "number" })
      .primaryKey()
      .references(() => shipments.id),
    /** وقت إنشاء الشحنة نفسه */
    at: instant("at").notNull(),
    source: text("source", { enum: ENTRY_SOURCES }).notNull(),
    /** موظفنا الذي أدخلها. فارغ لما دخل من عند التاجر */
    userId: uuid("user_id").references(() => users.id),
    merchantId: integer("merchant_id")
      .notNull()
      .references(() => merchants.id),
    branchId: integer("branch_id")
      .notNull()
      .references(() => branches.id),
  },
  (t) => [
    index("shipment_entries_at_idx").on(t.at, t.branchId, t.source, t.userId, t.merchantId),
    index("shipment_entries_user_idx")
      .on(t.userId, t.shipmentId)
      .where(sql`${t.userId} is not null`),
  ],
);

/** ما دخل من فروع من يسأل، للتقارير. من يرى الشحنة من فرع آخر يعرف مصدرها منها لا من هنا */
export const entryFacts = pgView("entry_facts", {
  shipmentId: bigint("shipment_id", { mode: "number" }).notNull(),
  at: instant("at").notNull(),
  source: text("source", { enum: ENTRY_SOURCES }).notNull(),
  userId: uuid("user_id"),
  merchantId: integer("merchant_id").notNull(),
  branchId: integer("branch_id").notNull(),
}).existing();

/**
 * زيارات كل مندوب في كل يوم بنتيجتها، كما تُعدّ في أيام الفرع: زيارة واحدة لها نتيجة واحدة.
 * صف المندوب لا يكتبه غيره في الوقت نفسه، فلا ينتظر أحد أحداً.
 */
export const courierVisits = pgTable(
  "courier_visits",
  {
    day: date("day", { mode: "string" }).notNull(),
    courierId: uuid("courier_id")
      .notNull()
      .references(() => users.id),
    branchId: integer("branch_id")
      .notNull()
      .references(() => branches.id),
    delivered: integer("delivered").notNull().default(0),
    failed: integer("failed").notNull().default(0),
  },
  (t) => [
    primaryKey({ columns: [t.day, t.courierId, t.branchId] }),
    index("courier_visits_courier_idx").on(t.courierId, t.day),
  ],
);

/**
 * وصل المندوب إلى التاجر ولم يستلم. الطلب نفسه يعود إلى الفرع ويُسند إلى غيره، فلا يبقى فيه من
 * ذهب إليه. تكتبه القاعدة عند كل زيارة كهذه (ملف الهجرة).
 */
export const pickupMisses = pgTable(
  "pickup_misses",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    pickupId: integer("pickup_id")
      .notNull()
      .references(() => pickups.id),
    courierId: uuid("courier_id")
      .notNull()
      .references(() => users.id),
    branchId: integer("branch_id")
      .notNull()
      .references(() => branches.id),
    reason: text("reason", { enum: PICKUP_MISS_CODES }).notNull(),
    at: instant("at").notNull(),
  },
  (t) => [index("pickup_misses_at_idx").on(t.at, t.branchId)],
);

/**
 * الشحنة كما تُعدّ في التقارير، بلا اسم ولا مبلغ. شروطها شروط قراءة الشحنة للموظف نفسها، وفيها
 * أعمدة الفهارس العريضة وحدها، فيُقرأ منها شهر الشركة كله ولا تُفتح الشحنات.
 */
export const shipmentFacts = pgView("shipment_facts", {
  id: bigint("id", { mode: "number" }).notNull(),
  status: text("status", { enum: STATUSES }).notNull(),
  direction: text("direction", { enum: DIRECTIONS }).notNull(),
  createdAt: instant("created_at").notNull(),
  statusChangedAt: instant("status_changed_at").notNull(),
  wentOutAt: instant("went_out_at"),
  attemptFailedAt: instant("attempt_failed_at"),
  postponedTo: date("postponed_to"),
  governorate: text("governorate", { enum: GOVERNORATE_CODES }).notNull(),
  merchantId: integer("merchant_id").notNull(),
  storeId: integer("store_id"),
  recipientPhone: text("recipient_phone").notNull(),
  splitFromId: bigint("split_from_id", { mode: "number" }),
  courierId: uuid("courier_id"),
  holderType: text("holder_type", { enum: HOLDER_TYPES }).notNull(),
  holderUserId: uuid("holder_user_id"),
  originBranchId: integer("origin_branch_id").notNull(),
  destinationBranchId: integer("destination_branch_id"),
  currentBranchId: integer("current_branch_id").notNull(),
  nextBranchId: integer("next_branch_id"),
}).existing();
