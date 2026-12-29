/** نقد المندوبين: إقفال كل منهم. وكل عدّ كما كُتب، في الإقفال ونقل النقد وجرد الصندوق */
import { CLOSING_ANSWERS, type NoteCounts } from "@dahab/shared";
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  smallint,
  text,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { boxChecks } from "./branch-cash.ts";
import { amount, instant } from "./columns.ts";
import { branches } from "./organization.ts";
import { cashTransfers } from "./transfers.ts";
import { users } from "./users.ts";

export const cashClosings = pgTable(
  "cash_closings",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    courierId: uuid("courier_id")
      .notNull()
      .references(() => users.id),
    courierName: text("courier_name").notNull(),
    branchId: integer("branch_id")
      .notNull()
      .references(() => branches.id),
    /** من استلم النقد، ويدخل في صندوقه */
    cashierId: uuid("cashier_id")
      .notNull()
      .references(() => users.id),
    cashierName: text("cashier_name").notNull(),
    startedAt: instant("started_at").notNull().defaultNow(),
    /** ما بذمته عند أول عدّ، وعدد شحناته، وما يُخصم له من عمولته */
    owed: amount("owed").notNull(),
    shipments: integer("shipments").notNull(),
    commission: amount("commission").notNull(),
    /** المعتمد. null حتى يُقفل */
    counted: amount("counted"),
    answer: text("answer", { enum: CLOSING_ANSWERS }),
    answeredAt: instant("answered_at"),
    /** اعترض المندوب على النقص بعد الإقفال. كلماته في القضية */
    objectedAt: instant("objected_at"),
    closedAt: instant("closed_at"),
    /** من حضر الإقفال أو أعاد العدّ، إذا بقي فرق */
    witnessId: uuid("witness_id").references(() => users.id),
    witnessName: text("witness_name"),
    note: text("note"),
  },
  (t) => [
    index("cash_closings_branch_idx").on(t.branchId, t.id),
    index("cash_closings_courier_idx").on(t.courierId, t.id),
    uniqueIndex("cash_closings_one_open").on(t.courierId).where(sql`${t.closedAt} is null`),
    // ما أُقفل وفيه فرق وحده: قليل، ولا يُعرف قبل أن يُعدّ
    index("cash_closings_difference_idx")
      .on(t.closedAt, t.courierId, t.branchId)
      .where(sql`${t.counted} <> ${t.owed} - ${t.commission}`),
    check("cash_closings_closed", sql`(${t.closedAt} is null) = (${t.counted} is null)`),
    // لا يستلم المندوب نقد نفسه، ولا يشهد المحاسب لنفسه
    check(
      "cash_closings_other_people",
      sql`${t.cashierId} <> ${t.courierId} and ${t.witnessId} <> ${t.cashierId}
        and ${t.witnessId} <> ${t.courierId}`,
    ),
  ],
);

/** كل عدّ بالفئات. لا يُعدّل ولا يُمسح */
export const cashCounts = pgTable(
  "cash_counts",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    /** ما عُدّ من أجله. واحد منها فقط */
    closingId: integer("closing_id").references(() => cashClosings.id),
    transferId: integer("transfer_id").references(() => cashTransfers.id),
    boxCheckId: integer("box_check_id").references(() => boxChecks.id),
    /** المرسل أو المستلم في نقل النقد */
    side: text("side", { enum: ["send", "receive"] }),
    position: smallint("position").notNull(),
    notes: jsonb("notes").$type<NoteCounts>().notNull(),
    total: amount("total").notNull(),
    countedBy: uuid("counted_by")
      .notNull()
      .references(() => users.id),
    countedByName: text("counted_by_name").notNull(),
    at: instant("at").notNull().defaultNow(),
    /** في فرع يعمل بنظامين: هل عُدّ نقد القديم في الجلسة نفسها. null حيث لا يُسأل */
    isOldCounted: boolean("is_old_counted"),
    oldWitnessName: text("old_witness_name"),
  },
  (t) => [
    check(
      "cash_counts_old_witness",
      sql`coalesce(${t.isOldCounted}, false) = (${t.oldWitnessName} is not null)`,
    ),
    unique("cash_counts_position").on(t.closingId, t.position),
    unique("cash_counts_transfer_position").on(t.transferId, t.side, t.position),
    unique("cash_counts_box_position").on(t.boxCheckId, t.position),
    check(
      "cash_counts_subject",
      sql`num_nonnulls(${t.closingId}, ${t.transferId}, ${t.boxCheckId}) = 1
        and (${t.transferId} is null) = (${t.side} is null)`,
    ),
  ],
);
