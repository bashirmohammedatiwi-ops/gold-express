/** المندوبون: مناطقهم وحمولتهم وإجازاتهم، ويوم كل منهم */
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { amount, instant } from "./columns.ts";
import { areas } from "./merchants.ts";
import { branches } from "./organization.ts";
import { users } from "./users.ts";

export const courierSetups = pgTable("courier_setups", {
  courierId: uuid("courier_id")
    .primaryKey()
    .references(() => users.id),
  /** كم شحنة في اليوم. null يتبع courierLoad في أرقام الفرع */
  load: integer("load"),
  /** أجره عن كل تسليم. صفر لمن يعمل براتب، وnull يتبع courierCommission في أرقام الفرع */
  commission: amount("commission"),
  /** يأخذ عمولته من نقده عند الإقفال، أو تُدفع له وحدها لاحقاً */
  takesCommissionAtClosing: boolean("takes_commission_at_closing").notNull().default(true),
});

export const courierAreas = pgTable(
  "courier_areas",
  {
    courierId: uuid("courier_id")
      .notNull()
      .references(() => users.id),
    areaId: integer("area_id")
      .notNull()
      .references(() => areas.id),
  },
  (t) => [
    primaryKey({ columns: [t.courierId, t.areaId] }),
    index("courier_areas_area_idx").on(t.areaId),
  ],
);

export const courierLeaves = pgTable(
  "courier_leaves",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    courierId: uuid("courier_id")
      .notNull()
      .references(() => users.id),
    from: date("from_day").notNull(),
    to: date("to_day").notNull(),
    note: text("note"),
  },
  (t) => [
    index("courier_leaves_courier_idx").on(t.courierId, t.to),
    check("courier_leaves_period", sql`${t.from} <= ${t.to}`),
  ],
);

/** يوم عمل واحد: وافق على قائمته، ثم أقفل بحضور شاهد */
export const courierDays = pgTable(
  "courier_days",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    courierId: uuid("courier_id")
      .notNull()
      .references(() => users.id),
    branchId: integer("branch_id")
      .notNull()
      .references(() => branches.id),
    day: date("day").notNull(),
    startedAt: instant("started_at").notNull().defaultNow(),
    acceptedAt: instant("accepted_at"),
    acceptedCount: integer("accepted_count").notNull().default(0),
    acceptedAmount: amount("accepted_amount").notNull().default(0),
    closedAt: instant("closed_at"),
    /** الشاهد من حسابه. لا يشهد المندوب لنفسه */
    witnessId: uuid("witness_id").references(() => users.id),
    witnessName: text("witness_name"),
    keptCount: integer("kept_count"),
    keptValue: amount("kept_value"),
    note: text("note"),
  },
  (t) => [
    unique("courier_days_courier_day").on(t.courierId, t.day),
    index("courier_days_branch_idx").on(t.branchId, t.day),
    check("courier_days_other_witness", sql`${t.witnessId} <> ${t.courierId}`),
    check("courier_days_witnessed", sql`(${t.closedAt} is null) = (${t.witnessId} is null)`),
  ],
);
