/** ما يُحفظ مجموعاً للتقارير: ما انتهى لا يتغير، فلا يُعدّ شهر كامل كل مرة. تملؤه sum_reports كل ساعة */
import { ENTRY_SOURCES } from "@dahab/shared";
import { bigint, date, index, integer, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { instant } from "./columns.ts";
import { merchants } from "./merchants.ts";
import { branches } from "./organization.ts";
import { shipments } from "./shipments.ts";
import { users } from "./users.ts";

export const REPORT_SUMS = ["entry_days", "repeat_orders"] as const;
/** إلى أي وقت جُمع كل منها. ما بعده يُقرأ من أصله، فالجواب كامل في كل لحظة */
export const reportSums = pgTable("report_sums", {
  name: text("name", { enum: REPORT_SUMS }).primaryKey(),
  until: instant("until").notNull(),
});

/**
 * ما دخل كل يوم من كل فرع. كل شحنة فيه مرتين: عند من أدخلها وعند تاجرها. صف لكل موظف مع كل
 * تاجر أقل بقليل من الشحنات نفسها، فلا يوفّر شيئاً. مصدرها shipment_entries، وهو لا يتغير.
 */
export const entryDays = pgTable(
  "entry_days",
  {
    kind: text("kind", { enum: ["who", "merchant"] }).notNull(),
    day: date("day", { mode: "string" }).notNull(),
    branchId: integer("branch_id")
      .notNull()
      .references(() => branches.id),
    source: text("source", { enum: ENTRY_SOURCES }).notNull(),
    /** في صفوف who وحدها. فارغ لما أدخله التجار */
    userId: uuid("user_id").references(() => users.id),
    /** في صفوف merchant وحدها */
    merchantId: integer("merchant_id").references(() => merchants.id),
    count: integer("count").notNull(),
    /** شحنة منها، يُقرأ الاسم كما كُتب فيها */
    lastId: bigint("last_id", { mode: "number" }).notNull(),
  },
  // فيه كل الأعمدة، فيُجمع الشهر منه وحده
  (t) => [
    index("entry_days_idx").on(
      ...[t.kind, t.day, t.branchId, t.source, t.userId, t.merchantId],
      ...[t.count, t.lastId],
    ),
  ],
);

/**
 * شحنة لزبون سبق أن أرسل إليه التاجر نفسه، والتي قبلها. أكثر من 95% من الزبائن لا يتكررون، فيُبدأ
 * تقرير المكرر من هنا لا من كل شحنات الشهر. قد يبقى فيه من تبدّل هاتفه، فالتقرير يعدّ من الشحنات.
 */
export const repeatOrders = pgTable(
  "repeat_orders",
  {
    shipmentId: bigint("shipment_id", { mode: "number" })
      .primaryKey()
      .references(() => shipments.id),
    at: instant("at").notNull(),
    previousId: bigint("previous_id", { mode: "number" }).notNull(),
    previousAt: instant("previous_at").notNull(),
  },
  (t) => [index("repeat_orders_at_idx").on(t.at, t.previousAt, t.shipmentId, t.previousId)],
);
