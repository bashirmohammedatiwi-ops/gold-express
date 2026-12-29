/** المندوبون: مناطقهم وحمولتهم وإجازاتهم، ويوم كل منهم */
import { COURIER_RESULTS, type CourierRate } from "@dahab/shared";
import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { amount, instant } from "./columns.ts";
import { areas } from "./merchants.ts";
import { branches } from "./organization.ts";
import { shipments } from "./shipments.ts";
import { users } from "./users.ts";

export const courierSetups = pgTable(
  "courier_setups",
  {
    courierId: uuid("courier_id")
      .primaryKey()
      .references(() => users.id),
    /** يعمل تحته: شحناته بعهدته هو، ونقدها وعمولتها على الرئيسي. null يعمل وحده */
    mainCourierId: uuid("main_courier_id").references(() => users.id),
    /** كم شحنة في اليوم. null يتبع courierLoad في أرقام الفرع */
    load: integer("load"),
    /** أجره عن كل تسليم. صفر لمن يعمل براتب، وnull يتبع courierCommission في أرقام الفرع */
    commission: amount("commission"),
    /** عمولته حسب المكان، تغلب commission. ترتيب المستويات في shared/courier-pay.ts */
    rates: jsonb("rates").$type<CourierRate[]>().notNull().default([]),
    /** عن كل شحنة يستلمها من تاجر. null يتبع pickupPay في أرقام الفرع */
    pickupPay: amount("pickup_pay"),
    /** راتبه في الشهر، وحده أو مع العمولة. لا يُصرف من هنا، ولا يخرج من نقد إقفاله أبداً */
    salary: amount("salary"),
    /** أقل من حد الفرع، لمن يحمل نقد نظامين أو بدأ حديثاً. null يتبع courierCashLimit */
    cashLimit: amount("cash_limit"),
    /** يأخذ عمولته من نقده عند الإقفال، أو تُدفع له وحدها لاحقاً */
    takesCommissionAtClosing: boolean("takes_commission_at_closing").notNull().default(true),
  },
  (t) => [
    index("courier_setups_main_idx").on(t.mainCourierId).where(sql`${t.mainCourierId} is not null`),
    check("courier_setups_not_himself", sql`${t.mainCourierId} <> ${t.courierId}`),
  ],
);

export const courierAreas = pgTable(
  "courier_areas",
  {
    courierId: uuid("courier_id")
      .notNull()
      .references(() => users.id),
    areaId: integer("area_id")
      .notNull()
      .references(() => areas.id),
    /** ترتيبه بين من يأخذونها: 1 تُقترح عليه أولاً. فارغ يعرفها بلا ترتيب */
    priority: integer("priority"),
  },
  (t) => [
    primaryKey({ columns: [t.courierId, t.areaId] }),
    uniqueIndex("courier_areas_priority").on(t.areaId, t.priority).where(sql`${t.priority} > 0`),
    check("courier_areas_priority_positive", sql`${t.priority} > 0`),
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

/** نتيجة سجلها المندوب بلا إنترنت، ثم وصلت وحال الشحنة لا تقبلها. لا تضيع، ويحسمها المشرف */
export const unplacedResults = pgTable(
  "unplaced_results",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    /** رقم الهاتف لها، فلا تُحفظ مرتين */
    requestId: uuid("request_id").notNull(),
    courierId: uuid("courier_id")
      .notNull()
      .references(() => users.id),
    branchId: integer("branch_id")
      .notNull()
      .references(() => branches.id),
    shipmentId: bigint("shipment_id", { mode: "number" })
      .notNull()
      .references(() => shipments.id),
    result: text("result", { enum: COURIER_RESULTS }).notNull(),
    collected: amount("collected"),
    note: text("note"),
    happenedAt: instant("happened_at").notNull(),
    receivedAt: instant("received_at").notNull().defaultNow(),
    /** لماذا لم تُقبل، كما قرأها المندوب */
    message: text("message").notNull(),
    settledAt: instant("settled_at"),
    settledBy: uuid("settled_by").references(() => users.id),
    settledByName: text("settled_by_name"),
    settledNote: text("settled_note"),
  },
  (t) => [
    unique("unplaced_results_request").on(t.requestId),
    index("unplaced_results_shipment_idx").on(t.shipmentId),
    index("unplaced_results_open_idx").on(t.courierId).where(sql`${t.settledAt} is null`),
    check("unplaced_results_settled", sql`(${t.settledAt} is null) = (${t.settledNote} is null)`),
  ],
);
