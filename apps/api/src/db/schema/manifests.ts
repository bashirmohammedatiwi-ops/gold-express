/** كشف التوزيع: قائمة خرج بها المندوب مرة واحدة، برقم لا يتغير */
import { MANIFEST_ENDINGS } from "@dahab/shared";
import { sql } from "drizzle-orm";
import {
  bigint,
  check,
  date,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { instant } from "./columns.ts";
import { branches } from "./organization.ts";
import { shipments } from "./shipments.ts";
import { users } from "./users.ts";

export const courierManifests = pgTable(
  "courier_manifests",
  {
    /** رقمه المطبوع */
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    branchId: integer("branch_id")
      .notNull()
      .references(() => branches.id),
    courierId: uuid("courier_id")
      .notNull()
      .references(() => users.id),
    courierName: text("courier_name").notNull(),
    day: date("day").notNull(),
    openedAt: instant("opened_at").notNull().defaultNow(),
    /** وافق عليه وخرج به. ما يأخذه بعدها في كشف جديد */
    leftAt: instant("left_at"),
  },
  (t) => [
    index("courier_manifests_branch_idx").on(t.branchId, t.id),
    index("courier_manifests_courier_idx").on(t.courierId, t.id),
    index("courier_manifests_day_idx").on(t.day, t.id),
    uniqueIndex("courier_manifests_one_open").on(t.courierId).where(sql`${t.leftAt} is null`),
  ],
);

export const manifestItems = pgTable(
  "manifest_items",
  {
    manifestId: integer("manifest_id")
      .notNull()
      .references(() => courierManifests.id),
    shipmentId: bigint("shipment_id", { mode: "number" })
      .notNull()
      .references(() => shipments.id),
    addedAt: instant("added_at").notNull().defaultNow(),
    /** كيف انتهت معه. null ما زالت معه */
    ending: text("ending", { enum: MANIFEST_ENDINGS }),
    endedAt: instant("ended_at"),
  },
  (t) => [
    primaryKey({ columns: [t.manifestId, t.shipmentId] }),
    index("manifest_items_shipment_idx").on(t.shipmentId, t.manifestId),
    check("manifest_items_ended", sql`(${t.ending} is null) = (${t.endedAt} is null)`),
  ],
);
