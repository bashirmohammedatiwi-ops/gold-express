/** «عند التسليم»: من يُدفع له قبل وصول نقده، وسقف كل تاجر والشركة، ومن بقي عليه دين */
import { EARLY_PAY_PAUSE_CODES, EARLY_PAY_STATUSES } from "@dahab/shared";
import { sql } from "drizzle-orm";
import {
  bigint,
  check,
  index,
  integer,
  pgTable,
  pgView,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { amount, createdAt, instant } from "./columns.ts";
import { merchants } from "./merchants.ts";
import { users } from "./users.ts";

export const earlyPays = pgTable(
  "early_pays",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    merchantId: integer("merchant_id")
      .notNull()
      .references(() => merchants.id),
    status: text("status", { enum: EARLY_PAY_STATUSES }).notNull().default("requested"),
    ceiling: amount("ceiling").notNull(),
    requestedBy: uuid("requested_by")
      .notNull()
      .references(() => users.id),
    requestedByName: text("requested_by_name").notNull(),
    requestNote: text("request_note"),
    createdAt: createdAt(),
    decidedBy: uuid("decided_by").references(() => users.id),
    decidedByName: text("decided_by_name"),
    decidedAt: instant("decided_at"),
    decisionNote: text("decision_note"),
    /** ما سُلّم قبله ينتظر نقده. تغيير السقف لا يغيره */
    startsAt: instant("starts_at"),
    pausedAt: instant("paused_at"),
    pauseReason: text("pause_reason", { enum: EARLY_PAY_PAUSE_CODES }),
    /** بعده لا يُحسب عليه ما حدث قبل القرار */
    resumedAt: instant("resumed_at"),
    endsAt: instant("ends_at"),
    endNote: text("end_note"),
  },
  (t) => [
    index("early_pays_status_idx").on(t.status, t.id),
    uniqueIndex("early_pays_one_request").on(t.merchantId).where(sql`${t.status} = 'requested'`),
    uniqueIndex("early_pays_one_active").on(t.merchantId).where(sql`${t.status} = 'active'`),
    check("early_pays_other_person", sql`${t.decidedBy} <> ${t.requestedBy}`),
    check("early_pays_starts", sql`${t.status} <> 'active' or ${t.startsAt} is not null`),
    check("early_pays_paused", sql`(${t.pausedAt} is null) = (${t.pauseReason} is null)`),
  ],
);

/** سقف الشركة. كل تغيير سطر جديد، والأخير يسري */
export const earlyPayLimits = pgTable("early_pay_limits", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  amount: amount("amount").notNull(),
  setBy: uuid("set_by")
    .notNull()
    .references(() => users.id),
  setByName: text("set_by_name").notNull(),
  at: createdAt(),
});

/** كل مدة بقي فيها الجاهز للتاجر أقل مما عليه. تكتبها مهمة كل ساعة */
export const merchantDebts = pgTable(
  "merchant_debts",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    merchantId: integer("merchant_id")
      .notNull()
      .references(() => merchants.id),
    since: instant("since").notNull().defaultNow(),
    until: instant("until"),
  },
  (t) => [
    index("merchant_debts_merchant_idx").on(t.merchantId, t.since),
    uniqueIndex("merchant_debts_one_open").on(t.merchantId).where(sql`${t.until} is null`),
  ],
);

/** ما يُدفع الآن قبل وصول نقده: الأقدم أولاً حتى يمتلئ السقف. تعريفه في ملف الهجرة */
export const earlyDues = pgView("early_dues", {
  id: bigint("id", { mode: "number" }).notNull(),
  merchantId: integer("merchant_id").notNull(),
  branchId: integer("branch_id").notNull(),
  amount: amount("amount").notNull(),
}).existing();
