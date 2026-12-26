/** تعويض التاجر عن شحنة، وكل من قرر فيه */
import {
  COMPENSATION_BASIS_CODES,
  COMPENSATION_REASON_CODES,
  COMPENSATION_STATUS_CODES,
  COMPENSATION_STEP_CODES,
  SCOPES,
} from "@dahab/shared";
import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  index,
  integer,
  pgTable,
  smallint,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { cases } from "./cases.ts";
import { amount, createdAt, instant } from "./columns.ts";
import { merchantMembers } from "./merchant-team.ts";
import { merchants } from "./merchants.ts";
import { branches } from "./organization.ts";
import { shipments } from "./shipments.ts";
import { users } from "./users.ts";

export const compensations = pgTable(
  "compensations",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    caseId: integer("case_id")
      .notNull()
      .references(() => cases.id),
    shipmentId: bigint("shipment_id", { mode: "number" })
      .notNull()
      .references(() => shipments.id),
    merchantId: integer("merchant_id")
      .notNull()
      .references(() => merchants.id),
    merchantName: text("merchant_name").notNull(),
    /** الفرع الذي ضاعت بعهدته. المصروف على الشركة، ويُسجل باسمه لقياس الأداء */
    branchId: integer("branch_id")
      .notNull()
      .references(() => branches.id),
    status: text("status", { enum: COMPENSATION_STATUS_CODES }).notNull().default("proposed"),
    reason: text("reason", { enum: COMPENSATION_REASON_CODES }).notNull(),
    basis: text("basis", { enum: COMPENSATION_BASIS_CODES }).notNull(),
    /** null ما دام النظام لا يعرف قيمتها، ويكتبها من يعمل على القضية */
    amount: amount("amount"),
    /** ما دخل مستحق التاجر. يزيد إذا قُبل اعتراضه، فيُدفع الفرق وحده */
    paidAmount: amount("paid_amount").notNull().default(0),
    isMass: boolean("is_mass").notNull().default(false),
    /** مدير الفرع طرف في القضية */
    involvesManager: boolean("involves_manager").notNull().default(false),
    note: text("note").notNull(),
    /** null إذا طلبه النظام عند إعلان الضياع */
    proposedBy: uuid("proposed_by").references(() => users.id),
    proposedByName: text("proposed_by_name"),
    createdAt: createdAt(),
    /** من يكفي للموافقة الآن. يُحسب من جديد مع كل مبلغ */
    neededScope: text("needed_scope", { enum: SCOPES }).notNull(),
    neededPeople: smallint("needed_people").notNull(),
    /** بعد كل اعتراض جولة جديدة، يقررها من لم يقرر قبلها */
    round: smallint("round").notNull().default(0),
    approvedAt: instant("approved_at"),
    payBy: instant("pay_by"),
    paidAt: instant("paid_at"),
    endedAt: instant("ended_at"),
  },
  (t) => [
    index("compensations_case_idx").on(t.caseId),
    index("compensations_merchant_idx").on(t.merchantId, t.id),
    // لا يُعوّض التاجر مرتين عن بضاعة واحدة، ولا تُعاد أجرتها مرتين
    uniqueIndex("compensations_one_live")
      .on(t.shipmentId, sql`(${t.reason} in ('delay', 'fee'))`)
      .where(sql`${t.status} not in ('rejected', 'taken_back')`),
    index("compensations_waiting_idx")
      .on(t.branchId, t.id)
      .where(sql`${t.status} in ('proposed', 'objected')`),
    index("compensations_pay_idx").on(t.payBy).where(sql`${t.status} = 'approved'`),
    index("compensations_month_idx").on(t.branchId, t.approvedAt),
    check("compensations_amount", sql`${t.amount} > 0 or ${t.status} in ('proposed', 'rejected')`),
    check(
      "compensations_paid",
      sql`(${t.paidAt} is null) = (${t.paidAmount} = 0)
        and (${t.paidAmount} > 0 or ${t.status} not in ('paid', 'taken_back'))`,
    ),
  ],
);

/** تُضاف فقط: من وافق أو رفض أو نقل جواب التاجر، وبأي مبلغ */
export const compensationSteps = pgTable(
  "compensation_steps",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    compensationId: integer("compensation_id")
      .notNull()
      .references(() => compensations.id),
    step: text("step", { enum: COMPENSATION_STEP_CODES }).notNull(),
    round: smallint("round").notNull(),
    amount: amount("amount"),
    actorId: uuid("actor_id").references(() => users.id),
    /** أجاب عنه من تطبيقه */
    memberId: integer("member_id").references(() => merchantMembers.id),
    actorName: text("actor_name"),
    actorScope: text("actor_scope", { enum: SCOPES }),
    note: text("note").notNull(),
    at: createdAt(),
  },
  (t) => [index("compensation_steps_idx").on(t.compensationId, t.id)],
);
