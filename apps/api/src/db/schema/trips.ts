/** الرحلات بين الفروع، وأكياسها */
import { BAG_STATUSES, TRIP_STATUSES } from "@dahab/shared";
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
  uuid,
} from "drizzle-orm/pg-core";
import { createdAt, instant } from "./columns.ts";
import { branches } from "./organization.ts";
import { shipments } from "./shipments.ts";
import { users } from "./users.ts";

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
  },
  (t) => [
    index("trips_from_idx").on(t.fromBranchId, t.id),
    index("trips_to_idx").on(t.toBranchId, t.id),
    index("trips_open_idx").on(t.toBranchId, t.expectedAt).where(sql`${t.closedAt} is null`),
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
