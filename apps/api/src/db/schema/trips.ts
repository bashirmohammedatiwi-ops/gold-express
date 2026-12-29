/** المسارات بين الفروع، ورحلاتها، وأكياسها */
import { BAG_STATUSES, CARRIED_BY_CODES, TRIP_STATUSES } from "@dahab/shared";
import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { createdAt, instant } from "./columns.ts";
import { branches } from "./organization.ts";
import { shipments } from "./shipments.ts";
import { users } from "./users.ts";

/** الطريق من فرع إلى فرع: من يحمل عليه، وكم يكلّف الشركة، ومتى يخرج. الرجوع مسار آخر */
export const branchRoutes = pgTable(
  "branch_routes",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    fromBranchId: integer("from_branch_id")
      .notNull()
      .references(() => branches.id),
    toBranchId: integer("to_branch_id")
      .notNull()
      .references(() => branches.id),
    carriedBy: text("carried_by", { enum: CARRIED_BY_CODES }).notNull(),
    /** اسم شركة النقل أو الحافلة. null حين يحملها مندوبنا */
    haulerName: text("hauler_name"),
    /** مندوب الربط: يقود السيارة، أو يسلّم الشحنات لمن يحملها. يُقترح عند فتح الرحلة */
    driverId: uuid("driver_id").references(() => users.id),
    /** عن الشحنة الواحدة، حسب منطقة زبونها */
    costCenter: integer("cost_center").notNull(),
    costOutskirts: integer("cost_outskirts").notNull(),
    /** مبلغ ثابت عن الرحلة نفسها، مهما حملت */
    costTrip: integer("cost_trip").notNull().default(0),
    /** 0 الأحد. الفارغة كل يوم */
    days: integer("days").array().notNull().default(sql`'{}'`),
    leavesAt: text("leaves_at"),
    hours: integer("hours"),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("branch_routes_way_unique").on(t.fromBranchId, t.toBranchId),
    index("branch_routes_to_idx").on(t.toBranchId),
    check("branch_routes_two_branches", sql`${t.fromBranchId} <> ${t.toBranchId}`),
    check(
      "branch_routes_costs",
      sql`${t.costCenter} >= 0 and ${t.costOutskirts} >= 0 and ${t.costTrip} >= 0`,
    ),
    check("branch_routes_hauler", sql`(${t.carriedBy} = 'courier') = (${t.haulerName} is null)`),
  ],
);

export const trips = pgTable(
  "trips",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    fromBranchId: integer("from_branch_id")
      .notNull()
      .references(() => branches.id),
    toBranchId: integer("to_branch_id")
      .notNull()
      .references(() => branches.id),
    driverId: uuid("driver_id")
      .notNull()
      .references(() => users.id),
    /** نسخة من الاسم، لأن فرع الوصول لا يرى موظفي فرع الانطلاق */
    driverName: text("driver_name").notNull(),
    vehicle: text("vehicle"),
    /** تمر بفرع الوصول في طريقها، فتأخذ شحنات ما بعده أيضاً */
    isRelay: boolean("is_relay").notNull().default(false),
    status: text("status", { enum: TRIP_STATUSES }).notNull().default("loading"),
    expectedAt: instant("expected_at").notNull(),
    openedBy: uuid("opened_by")
      .notNull()
      .references(() => users.id),
    openedAt: createdAt(),
    leftAt: instant("left_at"),
    arrivedAt: instant("arrived_at"),
    closedAt: instant("closed_at"),
    note: text("note"),
    /** نسخة من المسار يوم فُتحت */
    carriedBy: text("carried_by", { enum: CARRIED_BY_CODES }).notNull().default("courier"),
    haulerName: text("hauler_name"),
    /** تُكتب مرة عند الانطلاق، فلا يغيّرها تعديل المسار بعدها. null لرحلة لم تنطلق */
    centerCount: integer("center_count"),
    outskirtsCount: integer("outskirts_count"),
    /** ما حسبه المسار. null حين لا مسار بين الفرعين */
    routeCost: bigint("route_cost", { mode: "number" }),
    /** كلفتها على الشركة: ما حسبه المسار، أو ما كتبه مخوّل بسبب. ليست ديناً بين الفرعين */
    cost: bigint("cost", { mode: "number" }),
    costNote: text("cost_note"),
    costByName: text("cost_by_name"),
  },
  (t) => [
    index("trips_from_idx").on(t.fromBranchId, t.id),
    index("trips_to_idx").on(t.toBranchId, t.id),
    index("trips_open_idx").on(t.toBranchId, t.expectedAt).where(sql`${t.closedAt} is null`),
    index("trips_left_idx").on(t.leftAt),
    check(
      "trips_cost_reason",
      sql`${t.cost} >= 0 and (${t.costNote} is null) = (${t.costByName} is null)
        and (${t.costNote} is not null or ${t.cost} is not distinct from ${t.routeCost})`,
    ),
    check("trips_two_branches", sql`${t.fromBranchId} <> ${t.toBranchId}`),
    check(
      "trips_status_times",
      sql`(${t.status} in ('closed', 'cancelled')) = (${t.closedAt} is not null)
        and (${t.status} not in ('on_road', 'arrived', 'closed') or ${t.leftAt} is not null)
        and (${t.status} not in ('arrived', 'closed') or ${t.arrivedAt} is not null)`,
    ),
  ],
);

export const bags = pgTable(
  "bags",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    code: text("code").notNull().unique(),
    fromBranchId: integer("from_branch_id")
      .notNull()
      .references(() => branches.id),
    toBranchId: integer("to_branch_id")
      .notNull()
      .references(() => branches.id),
    status: text("status", { enum: BAG_STATUSES }).notNull().default("open"),
    tripId: integer("trip_id").references(() => trips.id),
    openedBy: uuid("opened_by")
      .notNull()
      .references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    index("bags_from_idx").on(t.fromBranchId, t.id),
    index("bags_to_idx").on(t.toBranchId, t.id),
    check("bags_two_branches", sql`${t.fromBranchId} <> ${t.toBranchId}`),
  ],
);

/** المنفيست: كل ما حُمِّل في الرحلة، ويبقى بعد وصوله */
export const tripShipments = pgTable(
  "trip_shipments",
  {
    tripId: integer("trip_id")
      .notNull()
      .references(() => trips.id),
    shipmentId: bigint("shipment_id", { mode: "number" })
      .notNull()
      .references(() => shipments.id),
    bagId: integer("bag_id").references(() => bags.id),
    loadedAt: instant("loaded_at").notNull(),
    arrivedAt: instant("arrived_at"),
    /** لم تُمسح عند إغلاق الرحلة. إذا وصلت بعدها يُملأ وقت وصولها وتبقى هذه */
    missedAt: instant("missed_at"),
  },
  (t) => [
    primaryKey({ columns: [t.tripId, t.shipmentId] }),
    index("trip_shipments_shipment_idx").on(t.shipmentId),
  ],
);
