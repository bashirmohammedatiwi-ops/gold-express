/** تذاكر الدعم وما قيل في كل منها، وكلمات ترفعها إلى طارئة */
import {
  TICKET_ASKER_CODES,
  TICKET_CHANNEL_CODES,
  TICKET_EVENT_CODES,
  TICKET_OUTCOME_CODES,
  TICKET_PRIORITY_CODES,
  TICKET_RATING_CODES,
  TICKET_STATUS_CODES,
  TICKET_TOPIC_CODES,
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
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { cases } from "./cases.ts";
import { createdAt, instant } from "./columns.ts";
import { merchantMembers } from "./merchant-team.ts";
import { merchants } from "./merchants.ts";
import { branches } from "./organization.ts";
import { payouts } from "./payouts.ts";
import { shipments } from "./shipments.ts";
import { users } from "./users.ts";

export const tickets = pgTable(
  "tickets",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    /** يولده تطبيق من فتحها، فلا تُفتح مرتين */
    requestId: uuid("request_id").notNull(),
    channel: text("channel", { enum: TICKET_CHANNEL_CODES }).notNull(),
    asker: text("asker", { enum: TICKET_ASKER_CODES }).notNull(),
    askerName: text("asker_name").notNull(),
    phone: text("phone").notNull(),
    topic: text("topic", { enum: TICKET_TOPIC_CODES }).notNull(),
    priority: text("priority", { enum: TICKET_PRIORITY_CODES }).notNull(),
    text: text("text").notNull(),
    shipmentId: bigint("shipment_id", { mode: "number" }).references(() => shipments.id),
    merchantId: integer("merchant_id").references(() => merchants.id),
    /** الكشف الذي يُسأل عنه */
    payoutId: integer("payout_id").references(() => payouts.id),
    /** فرع التاجر، أو الفرع الذي يوصل للزبون. null للإدارة العامة */
    branchId: integer("branch_id").references(() => branches.id),
    /** من عليه الشكوى، إذا عُرف. لا يراها ولا يعمل عليها */
    aboutId: uuid("about_id").references(() => users.id),
    aboutName: text("about_name"),
    /** شكوى على مدير: للإدارة العامة وحدها، ولمن سجل المكالمة */
    isPrivate: boolean("is_private").notNull().default(false),
    status: text("status", { enum: TICKET_STATUS_CODES }).notNull().default("open"),
    /** درجة التصعيد، كما في ESCALATION_LEVELS */
    level: smallint("level").notNull().default(0),
    /** null إذا لم يوجد في درجتها من يستلمها */
    ownerId: uuid("owner_id").references(() => users.id),
    ownerName: text("owner_name"),
    /** موعد أول رد، ثم موعد الحل بعده */
    dueAt: instant("due_at").notNull(),
    repliedAt: instant("replied_at"),
    /** من كتب أول رد. تكتبه القاعدة معه، ولو صارت التذكرة بعده بيد غيره */
    repliedBy: uuid("replied_by").references(() => users.id),
    /** منذ متى والدور على صاحبها */
    quietSince: instant("quiet_since"),
    openedBy: uuid("opened_by").references(() => users.id),
    /** من كتبها من فريق التاجر في تطبيقه */
    openedByMember: integer("opened_by_member").references(() => merchantMembers.id),
    openedByName: text("opened_by_name"),
    openedAt: createdAt(),
    closedAt: instant("closed_at"),
    outcome: text("outcome", { enum: TICKET_OUTCOME_CODES }),
    rating: text("rating", { enum: TICKET_RATING_CODES }),
    /** تقييم سيئ نظر فيه المدير */
    reviewedAt: instant("reviewed_at"),
    /** ما صارت إليه من خسارة أو مال */
    caseId: integer("case_id").references(() => cases.id),
    /** قضية السبب المتكرر التي عُدّت فيها */
    causeCaseId: integer("cause_case_id").references(() => cases.id),
  },
  (t) => [
    unique("tickets_request").on(t.requestId),
    index("tickets_branch_idx").on(t.branchId, t.id),
    index("tickets_created_idx").on(t.openedAt),
    index("tickets_replied_idx").on(t.repliedAt).where(sql`${t.repliedAt} is not null`),
    index("tickets_due_idx").on(t.dueAt, t.id).where(sql`${t.status} = 'open'`),
    index("tickets_live_idx").on(t.status, t.branchId).where(sql`${t.closedAt} is null`),
    index("tickets_owner_idx").on(t.ownerId, t.dueAt).where(sql`${t.closedAt} is null`),
    index("tickets_closed_idx").on(t.closedAt).where(sql`${t.closedAt} is not null`),
    index("tickets_bad_idx")
      .on(t.branchId, t.id)
      .where(sql`${t.rating} = 'bad' and ${t.reviewedAt} is null`),
    index("tickets_repeat_idx")
      .on(t.branchId, t.topic, t.openedAt)
      .where(sql`${t.causeCaseId} is null`),
    index("tickets_cause_idx").on(t.causeCaseId).where(sql`${t.causeCaseId} is not null`),
    index("tickets_merchant_idx").on(t.merchantId, t.id).where(sql`${t.asker} = 'merchant'`),
    index("tickets_member_idx")
      .on(t.openedByMember, t.openedAt)
      .where(sql`${t.openedByMember} is not null`),
    index("tickets_shipment_idx").on(t.shipmentId).where(sql`${t.shipmentId} is not null`),
    index("tickets_case_idx").on(t.caseId).where(sql`${t.caseId} is not null`),
    check(
      "tickets_closed",
      sql`(${t.closedAt} is null) = (${t.status} <> 'closed')
        and (${t.closedAt} is null) = (${t.outcome} is null)
        and (${t.rating} is null or ${t.outcome} = 'confirmed')`,
    ),
    check(
      "tickets_quiet",
      sql`(${t.quietSince} is not null) = (${t.status} in ('waiting', 'solved'))`,
    ),
    check("tickets_in_case", sql`${t.status} <> 'in_case' or ${t.caseId} is not null`),
  ],
);

/** تُضاف فقط */
export const ticketEvents = pgTable(
  "ticket_events",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    ticketId: integer("ticket_id")
      .notNull()
      .references(() => tickets.id),
    at: createdAt(),
    kind: text("kind", { enum: TICKET_EVENT_CODES }).notNull(),
    /** null للنظام نفسه */
    actorId: uuid("actor_id").references(() => users.id),
    memberId: integer("member_id").references(() => merchantMembers.id),
    actorName: text("actor_name"),
    note: text("note"),
  },
  (t) => [
    index("ticket_events_ticket_idx").on(t.ticketId, t.id),
    index("ticket_events_actor_idx").on(t.actorId, t.at),
  ],
);

export const urgentWords = pgTable("urgent_words", { word: text("word").primaryKey() });
