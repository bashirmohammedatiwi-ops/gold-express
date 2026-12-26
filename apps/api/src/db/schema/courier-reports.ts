/** ما بلّغ عنه المندوب من هاتفه، وأين كان، ومن رد عليه */
import { COURIER_REPORT_KINDS } from "@dahab/shared";
import { sql } from "drizzle-orm";
import {
  check,
  doublePrecision,
  index,
  integer,
  pgTable,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { cases } from "./cases.ts";
import { amount, instant } from "./columns.ts";
import { branches } from "./organization.ts";
import { users } from "./users.ts";

export const courierReports = pgTable(
  "courier_reports",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    /** رقم الهاتف له، فلا يُفتح مرتين */
    requestId: uuid("request_id").notNull(),
    kind: text("kind", { enum: COURIER_REPORT_KINDS }).notNull(),
    courierId: uuid("courier_id")
      .notNull()
      .references(() => users.id),
    courierName: text("courier_name").notNull(),
    branchId: integer("branch_id")
      .notNull()
      .references(() => branches.id),
    /** null: لم تقبله حال الشحنة، فينظر فيه المشرف */
    caseId: integer("case_id").references(() => cases.id),
    /** كما اختارها في هاتفه. قد لا تكون معه عندما يصل البلاغ */
    number: text("number"),
    amount: amount("amount"),
    place: text("place"),
    lat: doublePrecision("lat"),
    lng: doublePrecision("lng"),
    happenedAt: instant("happened_at").notNull(),
    receivedAt: instant("received_at").notNull().defaultNow(),
    answer: text("answer"),
    answeredAt: instant("answered_at"),
    answeredBy: uuid("answered_by").references(() => users.id),
    answeredByName: text("answered_by_name"),
  },
  (t) => [
    uniqueIndex("courier_reports_request").on(t.requestId),
    index("courier_reports_courier_idx").on(t.courierId, t.id),
    index("courier_reports_case_idx").on(t.caseId),
    index("courier_reports_waiting_idx").on(t.branchId).where(sql`${t.answeredAt} is null`),
    check("courier_reports_answer", sql`(${t.answer} is null) = (${t.answeredAt} is null)`),
    check("courier_reports_location", sql`(${t.lat} is null) = (${t.lng} is null)`),
  ],
);
