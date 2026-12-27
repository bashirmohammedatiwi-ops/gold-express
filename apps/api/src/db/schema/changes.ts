/** تغييرات طُلبت في الشحنات، ومن أكدها */
import {
  CHANGE_KINDS,
  CHANGE_PLACE_CODES,
  CHANGE_STATUS_CODES,
  CHANGE_TROUBLE_CODES,
  TICKET_ASKER_CODES,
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
import { createdAt, instant } from "./columns.ts";
import { merchantMembers } from "./merchant-team.ts";
import { branches } from "./organization.ts";
import { shipments } from "./shipments.ts";
import { users } from "./users.ts";

export const shipmentChanges = pgTable(
  "shipment_changes",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    /** يولده تطبيق من طلبه، فلا يُسجل مرتين */
    requestId: uuid("request_id").notNull(),
    shipmentId: bigint("shipment_id", { mode: "number" })
      .notNull()
      .references(() => shipments.id),
    kind: text("kind", { enum: CHANGE_KINDS }).notNull(),
    asker: text("asker", { enum: TICKET_ASKER_CODES }).notNull(),
    before: text("before"),
    after: text("after"),
    reason: text("reason"),
    /** كان عنوانها متعثراً قبل هذا التغيير، فيعود متعثراً إذا تراجع عنه صاحبه */
    addressFailedAt: instant("address_failed_at"),
    /** أكده صاحب الحساب برمز، فلا يتراجع عنه غيره */
    byOwner: boolean("by_owner").notNull().default(false),
    /** جهزه المساعد الذكي وأكده صاحبه */
    byAssistant: boolean("by_assistant").notNull().default(false),
    status: text("status", { enum: CHANGE_STATUS_CODES }).notNull(),
    askedAt: createdAt(),
    /** موظف عندنا سجله بعد اتصال. فارغ إذا طلبه موظف التاجر من تطبيقه، أو الزبون من صفحته */
    askedBy: uuid("asked_by").references(() => users.id),
    askedByMember: integer("asked_by_member").references(() => merchantMembers.id),
    askedByName: text("asked_by_name").notNull(),
    /** أين الشحنة ومن يؤكد. تتبع العهدة حتى يُؤكد التغيير */
    place: text("place", { enum: CHANGE_PLACE_CODES }).notNull(),
    branchId: integer("branch_id")
      .notNull()
      .references(() => branches.id),
    holderId: uuid("holder_id").references(() => users.id),
    dueAt: instant("due_at"),
    /** متى تجاوز مهلته وعرف به من فوقه */
    lateAt: instant("late_at"),
    answeredAt: instant("answered_at"),
    answeredBy: uuid("answered_by").references(() => users.id),
    answeredByName: text("answered_by_name"),
    trouble: text("trouble", { enum: CHANGE_TROUBLE_CODES }),
    answerNote: text("answer_note"),
    /** قرار المتابعة فيما لا يُنفذ بطلب التاجر وحده */
    decidedAt: instant("decided_at"),
    decidedBy: uuid("decided_by").references(() => users.id),
    decidedByName: text("decided_by_name"),
    decisionNote: text("decision_note"),
  },
  (t) => [
    unique("shipment_changes_request").on(t.requestId),
    index("shipment_changes_shipment_idx").on(t.shipmentId, t.id),
    index("shipment_changes_branch_idx").on(t.branchId, t.id),
    /** تغيير واحد مفتوح من كل نوع */
    uniqueIndex("shipment_changes_open")
      .on(t.shipmentId, t.kind)
      .where(sql`${t.status} in ('asked', 'waiting', 'stuck')`),
    index("shipment_changes_live_idx")
      .on(t.status, t.branchId, t.id)
      .where(sql`${t.status} in ('asked', 'waiting', 'stuck')`),
    index("shipment_changes_due_idx")
      .on(t.dueAt)
      .where(sql`${t.status} = 'waiting' and ${t.lateAt} is null`),
    check(
      "shipment_changes_one_asker",
      sql`num_nonnulls(${t.askedBy}, ${t.askedByMember}) = 1
        or (${t.asker} = 'customer' and num_nonnulls(${t.askedBy}, ${t.askedByMember}) = 0)`,
    ),
    check("shipment_changes_trouble", sql`${t.status} <> 'stuck' or ${t.trouble} is not null`),
  ],
);
