/** القضايا: شحنة مفقودة تُغلق وحدها إذا ظهرت، ونقد ناقص أو زائد ينتظر قراراً، ومندوب انقطع */
import { CASE_KINDS, CASE_OUTCOME_CODES } from "@dahab/shared";
import { sql } from "drizzle-orm";
import {
  bigint,
  check,
  index,
  integer,
  pgTable,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { boxChecks } from "./branch-cash.ts";
import { cashClosings } from "./cash.ts";
import { amount, createdAt, instant } from "./columns.ts";
import { branches } from "./organization.ts";
import { shipments } from "./shipments.ts";
import { cashTransfers } from "./transfers.ts";
import { users } from "./users.ts";

export const cases = pgTable(
  "cases",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    kind: text("kind", { enum: CASE_KINDS }).notNull(),
    /** ما فُتحت بسببه: شحنة ضاعت أو أُلغي تسليمها، أو عدّ نقد في إقفال أو نقل أو جرد */
    shipmentId: bigint("shipment_id", { mode: "number" }).references(() => shipments.id),
    closingId: integer("closing_id").references(() => cashClosings.id),
    transferId: integer("transfer_id").references(() => cashTransfers.id),
    boxCheckId: integer("box_check_id").references(() => boxChecks.id),
    /** الفرع الذي فُتحت فيه. null في الإدارة العامة */
    branchId: integer("branch_id").references(() => branches.id),
    /** آخر من استلمها. null إذا كانت على الفرع نفسه */
    heldById: uuid("held_by_id").references(() => users.id),
    heldByName: text("held_by_name").notNull(),
    value: amount("value").notNull(),
    note: text("note").notNull(),
    openedBy: uuid("opened_by")
      .notNull()
      .references(() => users.id),
    openedByName: text("opened_by_name").notNull(),
    openedAt: createdAt(),
    closedAt: instant("closed_at"),
    closedBy: uuid("closed_by").references(() => users.id),
    outcome: text("outcome", { enum: CASE_OUTCOME_CODES }),
    decisionNote: text("decision_note"),
    /** زيادة وافق المدير على إعادتها لصاحبها، وتنتظر من يصرفها من صندوقه */
    returnApprovedBy: uuid("return_approved_by").references(() => users.id),
  },
  (t) => [
    index("cases_branch_idx").on(t.branchId, t.id),
    uniqueIndex("cases_one_open").on(t.shipmentId, t.kind).where(sql`${t.closedAt} is null`),
    uniqueIndex("cases_one_absence")
      .on(t.heldById)
      .where(sql`${t.kind} = 'courier_absent' and ${t.closedAt} is null`),
    index("cases_closing_idx").on(t.closingId).where(sql`${t.closingId} is not null`),
    index("cases_transfer_idx").on(t.transferId).where(sql`${t.transferId} is not null`),
    index("cases_box_check_idx").on(t.boxCheckId).where(sql`${t.boxCheckId} is not null`),
    check(
      "cases_subject",
      sql`num_nonnulls(${t.shipmentId}, ${t.closingId}, ${t.transferId}, ${t.boxCheckId})
          = (case when ${t.kind} = 'courier_absent' then 0 else 1 end)
        and (${t.kind} <> 'missing' or ${t.shipmentId} is not null)
        and (${t.kind} <> 'cash_shortage' or ${t.shipmentId} is null)`,
    ),
    check("cases_closed", sql`(${t.closedAt} is null) = (${t.outcome} is null)`),
  ],
);
