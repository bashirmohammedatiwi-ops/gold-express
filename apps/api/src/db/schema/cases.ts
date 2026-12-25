/** القضايا. الآن قضية الفقدان وحدها، وتُغلق وحدها إذا ظهرت الشحنة */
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
import { amount, createdAt, instant } from "./columns.ts";
import { branches } from "./organization.ts";
import { shipments } from "./shipments.ts";
import { users } from "./users.ts";

export const cases = pgTable(
  "cases",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    kind: text("kind", { enum: CASE_KINDS }).notNull(),
    shipmentId: bigint("shipment_id", { mode: "number" })
      .notNull()
      .references(() => shipments.id),
    /** الفرع الذي فُتحت فيه */
    branchId: integer("branch_id")
      .notNull()
      .references(() => branches.id),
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
  },
  (t) => [
    index("cases_branch_idx").on(t.branchId, t.id),
    uniqueIndex("cases_one_open").on(t.shipmentId, t.kind).where(sql`${t.closedAt} is null`),
    check("cases_closed", sql`(${t.closedAt} is null) = (${t.outcome} is null)`),
  ],
);
