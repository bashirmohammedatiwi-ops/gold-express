/** طلبات الاستلام من التاجر، وكشوف العد بينه وبيننا: شحناته عند الاستلام، ورواجعه عند تسليمها */
import {
  HANDOVER_KIND_CODES,
  HANDOVER_STATUS_CODES,
  PICKUP_MISS_CODES,
  PICKUP_PART_CODES,
  PICKUP_STATUS_CODES,
  RETURN_FLAW_CODES,
} from "@dahab/shared";
import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { amount, createdAt, instant } from "./columns.ts";
import { merchantMembers } from "./merchant-team.ts";
import { merchants, stores } from "./merchants.ts";
import { branches } from "./organization.ts";
import { shipments } from "./shipments.ts";
import { users } from "./users.ts";

/** المكان الذي نستلم منه ونسلّم إليه: متجر، أو التاجر نفسه إذا لا متاجر له */
const place = () => ({
  merchantId: integer("merchant_id")
    .notNull()
    .references(() => merchants.id),
  storeId: integer("store_id"),
  branchId: integer("branch_id")
    .notNull()
    .references(() => branches.id),
});

export const handovers = pgTable(
  "handovers",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    kind: text("kind", { enum: HANDOVER_KIND_CODES }).notNull(),
    ...place(),
    status: text("status", { enum: HANDOVER_STATUS_CODES }).notNull().default("counting"),
    /** من بعهدته ما فيه وهو بيننا وبين التاجر. null إذا سُلّم الراجع في الفرع */
    courierId: uuid("courier_id").references(() => users.id),
    courierName: text("courier_name"),
    openedBy: uuid("opened_by")
      .notNull()
      .references(() => users.id),
    openedByName: text("opened_by_name").notNull(),
    openedAt: createdAt(),
    /** انتهى العد من جهتنا، وينتظر التاجر */
    sentAt: instant("sent_at"),
    endedAt: instant("ended_at"),
    confirmedByMember: integer("confirmed_by_member").references(() => merchantMembers.id),
    /** اسم من أكد من فريق التاجر، أو من عدّ معنا بلا تطبيق */
    confirmedByName: text("confirmed_by_name"),
    /** قال التاجر إن العدد مختلف، أو لماذا عاد الراجع */
    note: text("note"),
    /** أجر المندوب عن استلامها، ثابت من لحظة تأكيد التاجر */
    courierPay: amount("courier_pay").notNull().default(0),
    /** لمن كُتب هذا الأجر: من استلمها، أو مندوبه الرئيسي. null بلا أجر */
    payCourierId: uuid("pay_courier_id").references(() => users.id),
  },
  (t) => [
    foreignKey({
      columns: [t.storeId, t.merchantId],
      foreignColumns: [stores.id, stores.merchantId],
    }),
    index("handovers_branch_idx").on(t.branchId, t.id),
    index("handovers_merchant_idx").on(t.merchantId, t.id),
    index("handovers_open_idx")
      .on(t.branchId, t.id)
      .where(sql`${t.status} in ('counting', 'confirming')`),
    index("handovers_courier_idx")
      .on(t.courierId)
      .where(sql`${t.status} in ('counting', 'confirming')`),
    index("handovers_courier_pay_idx")
      .on(t.payCourierId, t.endedAt)
      .where(sql`${t.courierPay} > 0`),
    // عدّ واحد مفتوح من كل نوع لكل مكان. من يبدأه ثانية يكمل ما بدأ
    uniqueIndex("handovers_one_counting")
      .on(t.kind, t.merchantId, sql`coalesce(${t.storeId}, 0)`, t.branchId)
      .where(sql`${t.status} = 'counting'`),
    check(
      "handovers_times",
      sql`(${t.status} in ('done', 'cancelled')) = (${t.endedAt} is not null)
        and (${t.status} <> 'done' or ${t.confirmedByName} is not null)`,
    ),
  ],
);

export const handoverItems = pgTable(
  "handover_items",
  {
    handoverId: integer("handover_id")
      .notNull()
      .references(() => handovers.id),
    shipmentId: bigint("shipment_id", { mode: "number" })
      .notNull()
      .references(() => shipments.id),
    addedAt: createdAt(),
    /** ما زالت بين الطرفين. الشحنة في كشف مفتوح واحد */
    isOpen: boolean("is_open").notNull().default(true),
    flaw: text("flaw", { enum: RETURN_FLAW_CODES }),
    note: text("note"),
  },
  (t) => [
    primaryKey({ columns: [t.handoverId, t.shipmentId] }),
    uniqueIndex("handover_items_open").on(t.shipmentId).where(sql`${t.isOpen}`),
  ],
);

export const pickups = pgTable(
  "pickups",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    /** يولده تطبيق من طلبه، فلا يُسجل مرتين */
    requestId: uuid("request_id").notNull(),
    ...place(),
    day: date("day", { mode: "string" }).notNull(),
    part: text("part", { enum: PICKUP_PART_CODES }).notNull(),
    /** آخر موعده. بعده متأخر */
    dueAt: instant("due_at").notNull(),
    note: text("note"),
    status: text("status", { enum: PICKUP_STATUS_CODES }).notNull().default("waiting"),
    askedAt: createdAt(),
    /** موظف عندنا سجله لتاجر اتصل. null إذا طلبه من تطبيقه */
    askedBy: uuid("asked_by").references(() => users.id),
    askedByMember: integer("asked_by_member").references(() => merchantMembers.id),
    askedByName: text("asked_by_name").notNull(),
    courierId: uuid("courier_id").references(() => users.id),
    courierName: text("courier_name"),
    /** جاء ولم يستلم */
    missed: text("missed", { enum: PICKUP_MISS_CODES }),
    missedAt: instant("missed_at"),
    endedAt: instant("ended_at"),
    handoverId: integer("handover_id").references(() => handovers.id),
  },
  (t) => [
    foreignKey({
      columns: [t.storeId, t.merchantId],
      foreignColumns: [stores.id, stores.merchantId],
    }),
    unique("pickups_request").on(t.requestId),
    index("pickups_branch_idx").on(t.branchId, t.id),
    index("pickups_day_idx").on(t.day, t.branchId),
    index("pickups_open_idx").on(t.branchId, t.dueAt).where(sql`${t.endedAt} is null`),
    index("pickups_courier_idx").on(t.courierId).where(sql`${t.endedAt} is null`),
    /** طلب واحد مفتوح لكل مكان */
    uniqueIndex("pickups_one_open")
      .on(t.merchantId, sql`coalesce(${t.storeId}, 0)`)
      .where(sql`${t.endedAt} is null`),
    check("pickups_one_asker", sql`num_nonnulls(${t.askedBy}, ${t.askedByMember}) = 1`),
    check(
      "pickups_status",
      sql`(${t.status} in ('done', 'cancelled')) = (${t.endedAt} is not null)
        and (${t.status} not in ('assigned', 'on_way') or ${t.courierId} is not null)
        and (${t.status} <> 'waiting' or ${t.courierId} is null)`,
    ),
  ],
);
