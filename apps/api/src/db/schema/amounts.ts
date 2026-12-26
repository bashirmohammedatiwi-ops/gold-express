/** طلبات تغيير مبلغ الشحنة، ومن وافق عليها وكيف، وما كتبه التاجر سابقاً */
import {
  AMOUNT_KIND_CODES,
  AMOUNT_REASON_CODES,
  AMOUNT_STATUS_CODES,
  AMOUNT_WAY_CODES,
  LEAST_PERCENT,
  MOST_PERCENT,
} from "@dahab/shared";
import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  index,
  integer,
  pgTable,
  text,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { amount, createdAt, instant, updatedAt } from "./columns.ts";
import { merchantMembers } from "./merchant-team.ts";
import { merchants } from "./merchants.ts";
import { shipments } from "./shipments.ts";
import { users } from "./users.ts";

export const amountRequests = pgTable(
  "amount_requests",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    /** يولده تطبيق من طلبه، فلا يُسجل مرتين */
    requestId: uuid("request_id").notNull(),
    shipmentId: bigint("shipment_id", { mode: "number" })
      .notNull()
      .references(() => shipments.id),
    kind: text("kind", { enum: AMOUNT_KIND_CODES }).notNull().default("amount"),
    /** ما يستلمه المندوب من الزبون ويرجع إلى التاجر */
    backPieces: integer("back_pieces"),
    backWhat: text("back_what"),
    before: amount("before").notNull(),
    after: amount("after").notNull(),
    reason: text("reason", { enum: AMOUNT_REASON_CODES }),
    note: text("note"),
    status: text("status", { enum: AMOUNT_STATUS_CODES }).notNull(),
    askedAt: createdAt(),
    /** موظف عندنا. null إذا طلبه موظف التاجر من تطبيقه */
    askedBy: uuid("asked_by").references(() => users.id),
    askedByMember: integer("asked_by_member").references(() => merchantMembers.id),
    askedByName: text("asked_by_name").notNull(),
    /** متى يظهر لصاحب الحساب، ولو لم يرد من قبله */
    ownerFrom: instant("owner_from").notNull(),
    /** تجاوز حد من رآه، أو لا أحد غير صاحب الحساب يوافق عليه */
    ownerOnly: boolean("owner_only").notNull(),
    /** null إذا لا أحد ينتظر عند الزبون */
    dueAt: instant("due_at"),
    way: text("way", { enum: AMOUNT_WAY_CODES }),
    answeredAt: instant("answered_at"),
    /** من وافق أو رفض من فريق التاجر. ومع الرمز صاحب الحساب */
    answeredByMember: integer("answered_by_member").references(() => merchantMembers.id),
    answeredByName: text("answered_by_name"),
    /** موظفنا الذي كتب الرمز */
    confirmedBy: uuid("confirmed_by").references(() => users.id),
  },
  (t) => [
    unique("amount_requests_request").on(t.requestId),
    index("amount_requests_shipment_idx").on(t.shipmentId, t.id),
    /** طلب واحد ينتظر في الشحنة */
    uniqueIndex("amount_requests_waiting").on(t.shipmentId).where(sql`${t.status} = 'waiting'`),
    index("amount_requests_due_idx").on(t.dueAt).where(sql`${t.status} = 'waiting'`),
    /** مجموع ما خفّضه موظف اليوم */
    index("amount_requests_member_idx")
      .on(t.answeredByMember, t.answeredAt)
      .where(sql`${t.status} = 'approved'`),
    check(
      "amount_requests_amounts",
      sql`${t.after} >= 0 and (${t.kind} <> 'amount' or ${t.before} <> ${t.after})`,
    ),
    check(
      "amount_requests_back",
      sql`num_nonnulls(${t.backPieces}, ${t.backWhat}) = case ${t.kind} when 'amount' then 0 else 2 end`,
    ),
    check("amount_requests_one_asker", sql`num_nonnulls(${t.askedBy}, ${t.askedByMember}) = 1`),
    check(
      "amount_requests_approval",
      sql`(${t.status} = 'approved') = (${t.way} is not null) and (${t.way} is null or ${t.answeredAt} is not null)`,
    ),
  ],
);

/** ما يقبله التاجر بلا سؤال. لا يقرؤه إلا صاحب الحساب والنظام، فلا يعرفه من يفاوض الزبون */
export const merchantRules = pgTable(
  "merchant_rules",
  {
    merchantId: integer("merchant_id")
      .primaryKey()
      .references(() => merchants.id),
    minPercent: integer("min_percent"),
    updatedAt: updatedAt(),
  },
  (t) => [
    check(
      "merchant_rules_percent",
      sql`${t.minPercent} between ${sql.raw(String(LEAST_PERCENT))} and ${sql.raw(String(MOST_PERCENT))}`,
    ),
  ],
);
