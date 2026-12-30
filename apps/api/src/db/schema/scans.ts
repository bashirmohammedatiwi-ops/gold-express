/** محطة المسح: كل عمل مسح، وكل مسحة فيه مقبولة كانت أو مرفوضة */

import type { Scan } from "@dahab/shared";
import { SCAN_KINDS } from "@dahab/shared";
import { bigint, index, integer, jsonb, pgTable, text, unique, uuid } from "drizzle-orm/pg-core";
import { createdAt, instant } from "./columns.ts";
import { merchants } from "./merchants.ts";
import { branches, stations } from "./organization.ts";
import { shipments } from "./shipments.ts";
import { bags, trips } from "./trips.ts";
import { users } from "./users.ts";

export const scanSessions = pgTable(
  "scan_sessions",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    kind: text("kind", { enum: SCAN_KINDS }).notNull(),
    branchId: integer("branch_id")
      .notNull()
      .references(() => branches.id),
    stationId: integer("station_id").references(() => stations.id),
    courierId: uuid("courier_id").references(() => users.id),
    tripId: integer("trip_id").references(() => trips.id),
    bagId: integer("bag_id").references(() => bags.id),
    merchantId: integer("merchant_id").references(() => merchants.id),
    /** اسم المندوب أو الكيس أو التاجر لحظة الفتح */
    subject: text("subject"),
    openedBy: uuid("opened_by")
      .notNull()
      .references(() => users.id),
    openedByName: text("opened_by_name").notNull(),
    openedAt: createdAt(),
    closedAt: instant("closed_at"),
    closedBy: uuid("closed_by").references(() => users.id),
    note: text("note"),
    /** تتحدث مع كل مسحة، فلا تُعد المسحات عند كل ضغطة */
    scanned: integer("scanned").notNull().default(0),
    refused: integer("refused").notNull().default(0),
  },
  (t) => [
    index("scan_sessions_branch_idx").on(t.branchId, t.id),
    // عمل واحد مفتوح لكل موضوع. من يفتحه ثانية يكمل ما بدأه غيره
    unique("scan_sessions_one_open")
      .on(t.kind, t.branchId, t.courierId, t.tripId, t.bagId, t.merchantId, t.closedAt)
      .nullsNotDistinct(),
  ],
);

/** تُضاف فقط */
export const scans = pgTable(
  "scans",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    sessionId: integer("session_id")
      .notNull()
      .references(() => scanSessions.id),
    requestId: uuid("request_id").notNull().unique(),
    /** ما أدخله القارئ بعد توحيد الأرقام، قبل تحويل وصل التاجر إلى رقم الشحنة. فارغ للمسحات القديمة. */
    requestCode: text("request_code"),
    /** الرحلة التي وافق الموظف صراحة على استلام الشحنة منها في هذه المحاولة */
    confirmedTripId: integer("confirmed_trip_id"),
    code: text("code").notNull(),
    shipmentId: bigint("shipment_id", { mode: "number" }).references(() => shipments.id),
    bagId: integer("bag_id").references(() => bags.id),
    count: integer("count").notNull(),
    /** null إذا قُبلت */
    refusal: text("refusal"),
    message: text("message").notNull(),
    place: jsonb("place").$type<Scan["place"]>(),
    /** كُتب رقمها باليد لهذا السبب */
    typedReason: text("typed_reason"),
    actorId: uuid("actor_id")
      .notNull()
      .references(() => users.id),
    at: instant("at").notNull().defaultNow(),
  },
  (t) => [
    // فيه السبب والوقت أيضاً: تقرير أسباب الرفض لثلاثين يوماً يُقرأ منه وحده، بلا المرور على المسحات
    index("scans_session_idx").on(t.sessionId, t.id, t.refusal, t.at),
    index("scans_shipment_idx").on(t.sessionId, t.shipmentId),
    // لحذف القديم. الجدول يُضاف إليه بالترتيب، فيكفيه فهرس صغير
    index("scans_at_idx").using("brin", t.at),
  ],
);
