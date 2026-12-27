/** المساعد الذكي: محادثاته، وما جهزه من تغييرات، وما قرأه من تذاكر، وكلفته */
import {
  ASKED_KINDS,
  ASSISTANT_CHANGE_STATES,
  ASSISTANT_COST_CAP_USD,
  type AskedKind,
  type AssistantFact,
  CHANGE_WAYS,
  READING_VERDICT_CODES,
  TICKET_PRIORITY_CODES,
  TICKET_TOPIC_CODES,
  type TicketTopic,
} from "@dahab/shared";
import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { instant } from "./columns.ts";
import { merchantMembers } from "./merchant-team.ts";
import { merchants } from "./merchants.ts";
import { shipments } from "./shipments.ts";
import { tickets } from "./tickets.ts";
import { users } from "./users.ts";

/** صف واحد يضيفه الترحيل */
export const assistantSettings = pgTable(
  "assistant_settings",
  {
    id: integer("id").primaryKey().default(1),
    capUsd: integer("cap_usd").notNull().default(ASSISTANT_COST_CAP_USD),
    stoppedKinds: text("stopped_kinds").array().$type<AskedKind[]>().notNull().default([]),
    automaticTopics: text("automatic_topics").array().$type<TicketTopic[]>().notNull().default([]),
  },
  (t) => [check("assistant_settings_one_row", sql`${t.id} = 1`)],
);

/** ما صُرف في الشهر، بجزء من مليون من الدولار */
export const assistantMonths = pgTable("assistant_months", {
  month: date("month").primaryKey(),
  spentMicros: bigint("spent_micros", { mode: "number" }).notNull().default(0),
  chats: integer("chats").notNull().default(0),
  tickets: integer("tickets").notNull().default(0),
});

/** ما قاله المراجع في عينة الأسبوع. null قبلها */
const reviewed = {
  isRight: boolean("is_right"),
  reviewNote: text("review_note"),
  reviewedAt: instant("reviewed_at"),
};

export const assistantChats = pgTable(
  "assistant_chats",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    memberId: integer("member_id")
      .notNull()
      .references(() => merchantMembers.id),
    merchantId: integer("merchant_id")
      .notNull()
      .references(() => merchants.id),
    lastAt: instant("last_at").notNull().defaultNow(),
    ...reviewed,
  },
  (t) => [
    index("assistant_chats_member_idx").on(t.memberId, t.lastAt),
    index("assistant_chats_last_idx").on(t.lastAt),
  ],
);

export const assistantMessages = pgTable(
  "assistant_messages",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    chatId: integer("chat_id")
      .notNull()
      .references(() => assistantChats.id, { onDelete: "cascade" }),
    /** لرسالة التاجر وحدها */
    requestId: uuid("request_id"),
    isMine: boolean("is_mine").notNull(),
    text: text("text").notNull(),
    facts: jsonb("facts").$type<AssistantFact[]>().notNull().default([]),
    /** فشل جوابها، فلا تظهر له. تبقى لتُحسب من رسائل يومه، فالمزود يحسبها أيضاً */
    isUnanswered: boolean("is_unanswered").notNull().default(false),
    at: instant("at").notNull().defaultNow(),
  },
  (t) => [
    unique("assistant_messages_request").on(t.requestId),
    index("assistant_messages_chat_idx").on(t.chatId, t.id),
  ],
);

/** تغيير جهزه، ولا يُنفذ حتى يؤكده صاحبه. رقمه هو رقم طلب التغيير بعد إرساله */
export const assistantChanges = pgTable(
  "assistant_changes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    messageId: integer("message_id").references(() => assistantMessages.id, {
      onDelete: "cascade",
    }),
    ticketId: integer("ticket_id").references(() => tickets.id),
    merchantId: integer("merchant_id")
      .notNull()
      .references(() => merchants.id),
    shipmentId: bigint("shipment_id", { mode: "number" })
      .notNull()
      .references(() => shipments.id),
    kind: text("kind", { enum: ASKED_KINDS as [AskedKind, ...AskedKind[]] }).notNull(),
    before: text("before"),
    after: text("after"),
    /** طريقه حين عُرض. يُفحص من جديد عند إرساله */
    way: text("way", { enum: CHANGE_WAYS }).notNull(),
    why: text("why"),
    state: text("state", { enum: ASSISTANT_CHANGE_STATES }).notNull().default("proposed"),
    at: instant("at").notNull().defaultNow(),
  },
  (t) => [
    check("assistant_changes_one_place", sql`num_nonnulls(${t.messageId}, ${t.ticketId}) = 1`),
    index("assistant_changes_message_idx").on(t.messageId),
    index("assistant_changes_ticket_idx").on(t.ticketId),
  ],
);

export const ticketReadings = pgTable(
  "ticket_readings",
  {
    ticketId: integer("ticket_id")
      .primaryKey()
      .references(() => tickets.id),
    at: instant("at").notNull().defaultNow(),
    /** null ما دام يقرؤها، أو لم يستطع */
    summary: text("summary"),
    nextStep: text("next_step"),
    topic: text("topic", { enum: TICKET_TOPIC_CODES }),
    priority: text("priority", { enum: TICKET_PRIORITY_CODES }),
    reply: text("reply"),
    /** ما وصل صاحبها فعلاً */
    sent: text("sent"),
    verdict: text("verdict", { enum: READING_VERDICT_CODES }),
    verdictNote: text("verdict_note"),
    judgedBy: uuid("judged_by").references(() => users.id),
    judgedAt: instant("judged_at"),
    ...reviewed,
  },
  (t) => [
    index("ticket_readings_topic_idx").on(t.topic, t.judgedAt),
    index("ticket_readings_at_idx").on(t.at),
  ],
);
