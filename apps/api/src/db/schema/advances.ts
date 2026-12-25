/** سلف التجار: لمن فُتحت، وكل سلفة من طلبها إلى آخر تسديد، وما حدث فيها */
import {
  ADVANCE_EVENT_CODES,
  ADVANCE_FULL_REASON_CODES,
  ADVANCE_STATUS_CODES,
} from "@dahab/shared";
import { sql } from "drizzle-orm";
import { check, index, integer, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { cases } from "./cases.ts";
import { amount, createdAt, instant } from "./columns.ts";
import { merchants } from "./merchants.ts";
import { branches } from "./organization.ts";
import { users } from "./users.ts";

/** لا صف لتاجر يعني أن السلفة لم تُفتح له */
export const advanceTerms = pgTable("advance_terms", {
  merchantId: integer("merchant_id")
    .primaryKey()
    .references(() => merchants.id),
  /** أعلى سلفة له، ولو كان سقفه المحسوب أكبر. null أُغلقت له */
  ceiling: amount("ceiling"),
});

export const advances = pgTable(
  "advances",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    merchantId: integer("merchant_id")
      .notNull()
      .references(() => merchants.id),
    merchantName: text("merchant_name").notNull(),
    /** فرع محاسبة التاجر، ومن صندوقه تُصرف */
    branchId: integer("branch_id")
      .notNull()
      .references(() => branches.id),
    status: text("status", { enum: ADVANCE_STATUS_CODES }).notNull().default("requested"),
    /** المطلوب، ثم ما وافقت عليه الإدارة، ثم ما صُرف */
    amount: amount("amount").notNull(),
    repaid: amount("repaid").notNull().default(0),
    writtenOff: amount("written_off").notNull().default(0),
    requestedBy: uuid("requested_by")
      .notNull()
      .references(() => users.id),
    requestedByName: text("requested_by_name").notNull(),
    requestNote: text("request_note").notNull(),
    createdAt: createdAt(),
    decidedBy: uuid("decided_by").references(() => users.id),
    decidedByName: text("decided_by_name"),
    decisionNote: text("decision_note"),
    /** تُصرف قبله أو تُلغى الموافقة */
    payBy: instant("pay_by"),
    paidAt: instant("paid_at"),
    paidBy: uuid("paid_by").references(() => users.id),
    paidByName: text("paid_by_name"),
    receiverName: text("receiver_name"),
    /** رقم السند الذي وقّعه التاجر */
    paper: text("paper"),
    /** بعده يُخصم كل ما يصير جاهزاً. يتقدم إذا نقص سقفه أو أُوقف حسابه */
    fullFrom: instant("full_from"),
    fullReason: text("full_reason", { enum: ADVANCE_FULL_REASON_CODES }),
    /** آخر مرة قورن فيها الباقي بالسقف. كل يوم مرة */
    checkedAt: instant("checked_at"),
    caseId: integer("case_id").references(() => cases.id),
    endedAt: instant("ended_at"),
  },
  (t) => [
    // سلفة واحدة حية لكل تاجر
    uniqueIndex("advances_one_live")
      .on(t.merchantId)
      .where(sql`${t.status} in ('requested', 'approved', 'open')`),
    index("advances_status_idx").on(t.status, t.id),
    index("advances_merchant_idx").on(t.merchantId, t.id),
    check("advances_other_person", sql`${t.decidedBy} <> ${t.requestedBy}`),
    check("advances_other_payer", sql`${t.paidBy} <> ${t.decidedBy}`),
    check(
      "advances_sums",
      sql`${t.repaid} >= 0 and ${t.writtenOff} >= 0 and ${t.repaid} + ${t.writtenOff} <= ${t.amount}`,
    ),
    check(
      "advances_ended",
      sql`${t.status} not in ('repaid', 'written_off') or ${t.repaid} + ${t.writtenOff} = ${t.amount}`,
    ),
    check(
      "advances_paid",
      sql`${t.status} not in ('open', 'repaid', 'written_off')
        or (${t.paidAt} is not null and ${t.paper} is not null and ${t.fullFrom} is not null)`,
    ),
  ],
);

export const advanceEvents = pgTable(
  "advance_events",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    advanceId: integer("advance_id")
      .notNull()
      .references(() => advances.id),
    at: createdAt(),
    kind: text("kind", { enum: ADVANCE_EVENT_CODES }).notNull(),
    /** null للنظام نفسه */
    actorId: uuid("actor_id").references(() => users.id),
    actorName: text("actor_name"),
    amount: amount("amount"),
    note: text("note"),
  },
  (t) => [index("advance_events_advance_idx").on(t.advanceId, t.id)],
);
