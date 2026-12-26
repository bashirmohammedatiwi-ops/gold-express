/** شحنات وقفت خارج عدد الاستلام: تغليف ضعيف، أو قيمة تحتاج موافقة المدير. تبقى دليلاً بعد الاستلام */
import { PICKUP_CHECK_ANSWER_CODES, PICKUP_CHECK_KINDS } from "@dahab/shared";
import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  index,
  integer,
  pgTable,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { createdAt, instant } from "./columns.ts";
import { handovers } from "./handovers.ts";
import { merchantMembers } from "./merchant-team.ts";
import { shipmentPhotos } from "./photos.ts";
import { shipments } from "./shipments.ts";
import { users } from "./users.ts";

export const pickupChecks = pgTable(
  "pickup_checks",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    handoverId: integer("handover_id")
      .notNull()
      .references(() => handovers.id),
    shipmentId: bigint("shipment_id", { mode: "number" })
      .notNull()
      .references(() => shipments.id),
    kind: text("kind", { enum: PICKUP_CHECK_KINDS }).notNull(),
    /** القيمة التي وافق عليها المدير. إذا زادت بعدها يُسأل من جديد */
    value: integer("value"),
    seal: text("seal"),
    photo: uuid("photo").references(() => shipmentPhotos.id),
    askedBy: uuid("asked_by")
      .notNull()
      .references(() => users.id),
    askedByName: text("asked_by_name").notNull(),
    askedAt: createdAt(),
    /** ما زالت خارج العدد بسببه */
    isOpen: boolean("is_open").notNull().default(true),
    answer: text("answer", { enum: PICKUP_CHECK_ANSWER_CODES }),
    answeredAt: instant("answered_at"),
    answeredBy: uuid("answered_by").references(() => users.id),
    answeredByMember: integer("answered_by_member").references(() => merchantMembers.id),
    /** من أجاب، أو من كتب المندوب اسمه لتاجر بلا تطبيق */
    answeredByName: text("answered_by_name"),
  },
  (t) => [
    uniqueIndex("pickup_checks_open").on(t.shipmentId).where(sql`${t.isOpen}`),
    index("pickup_checks_shipment_idx").on(t.shipmentId),
    index("pickup_checks_file_idx").on(t.handoverId),
    index("pickup_checks_photo_idx").on(t.photo),
    check(
      "pickup_checks_kind",
      sql`case ${t.kind} when 'packing' then ${t.photo} is not null and ${t.value} is null
        else ${t.value} is not null end`,
    ),
    check("pickup_checks_answer", sql`(${t.answer} is null) = (${t.answeredAt} is null)`),
  ],
);
