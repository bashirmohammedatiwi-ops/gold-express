/** مهام المتابعة، ونتيجة كل اتصال. المهمة المفتوحة واحدة لكل شحنة، والاتصال لا يُعدّل */
import {
  CALL_PARTY_CODES,
  CALL_RESULT_CODES,
  FOLLOW_UP_KINDS,
  FOLLOW_UP_OUTCOME_CODES,
} from "@dahab/shared";
import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  pgTable,
  smallint,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { createdAt, instant } from "./columns.ts";
import { branches } from "./organization.ts";
import { shipments } from "./shipments.ts";
import { users } from "./users.ts";

export const followUps = pgTable(
  "follow_ups",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    shipmentId: bigint("shipment_id", { mode: "number" })
      .notNull()
      .references(() => shipments.id),
    /** الفرع الذي توصل منه */
    branchId: integer("branch_id")
      .notNull()
      .references(() => branches.id),
    kind: text("kind", { enum: FOLLOW_UP_KINDS }).notNull(),
    /** ترتيبها كما في rankOf. مكتوب هنا ليقرأه الفهرس */
    rank: smallint("rank").notNull(),
    party: text("party", { enum: CALL_PARTY_CODES }).notNull().default("customer"),
    /** القرار للتاجر، فلا نعود إلى الزبون إذا لم يرد التاجر */
    merchantDecides: boolean("merchant_decides").notNull().default(false),
    /** اتصالات بالزبون بلا رد */
    unanswered: smallint("unanswered").notNull().default(0),
    unansweredAt: instant("unanswered_at"),
    nextAt: instant("next_at").notNull().defaultNow(),
    /** ما كتبه من طلب الاتصال */
    note: text("note"),
    openedAt: createdAt(),
    holderId: uuid("holder_id").references(() => users.id),
    holderName: text("holder_name"),
    heldUntil: instant("held_until"),
    closedAt: instant("closed_at"),
    closedBy: uuid("closed_by").references(() => users.id),
    outcome: text("outcome", { enum: FOLLOW_UP_OUTCOME_CODES }),
  },
  (t) => [
    uniqueIndex("follow_ups_one_open").on(t.shipmentId).where(sql`${t.closedAt} is null`),
    index("follow_ups_shipment_idx").on(t.shipmentId, t.openedAt),
    // المهمة التالية: لفرع واحد، ولمن يعمل للشركة كلها
    index("follow_ups_branch_queue_idx")
      .on(t.branchId, t.rank, t.nextAt, t.id)
      .where(sql`${t.closedAt} is null`),
    index("follow_ups_queue_idx").on(t.rank, t.nextAt, t.id).where(sql`${t.closedAt} is null`),
    index("follow_ups_holder_idx").on(t.holderId).where(sql`${t.closedAt} is null`),
    index("follow_ups_closed_idx").on(t.branchId, t.closedAt),
    check(
      "follow_ups_closed",
      sql`(${t.closedAt} is null) = (${t.outcome} is null)
        and (${t.closedAt} is null or ${t.holderId} is null)`,
    ),
    check(
      "follow_ups_held",
      sql`(${t.holderId} is null) = (${t.heldUntil} is null)
        and (${t.holderId} is null) = (${t.holderName} is null)`,
    ),
  ],
);

/** تُضاف فقط. وهي في الخط الزمني للشحنة أيضاً */
export const followUpCalls = pgTable(
  "follow_up_calls",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    /** null لاتصال سُجل من صفحة الشحنة وليس لها مهمة */
    followUpId: bigint("follow_up_id", { mode: "number" }).references(() => followUps.id),
    shipmentId: bigint("shipment_id", { mode: "number" })
      .notNull()
      .references(() => shipments.id),
    branchId: integer("branch_id")
      .notNull()
      .references(() => branches.id),
    party: text("party", { enum: CALL_PARTY_CODES }).notNull(),
    result: text("result", { enum: CALL_RESULT_CODES }).notNull(),
    /** الموعد الذي وعدنا به */
    date: date("date"),
    note: text("note"),
    actorId: uuid("actor_id")
      .notNull()
      .references(() => users.id),
    actorName: text("actor_name").notNull(),
    at: createdAt(),
  },
  (t) => [
    index("follow_up_calls_shipment_idx").on(t.shipmentId, t.id),
    index("follow_up_calls_branch_idx").on(t.branchId, t.at),
    // تقارير الاتصالات: شهر الشركة منه وحده
    index("follow_up_calls_at_idx").on(t.at, t.branchId, t.actorId, t.result, t.shipmentId),
    index("follow_up_calls_promise_idx").on(t.branchId, t.date).where(sql`${t.date} is not null`),
  ],
);
