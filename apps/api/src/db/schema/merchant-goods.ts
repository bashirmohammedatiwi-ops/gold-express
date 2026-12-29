/** بضاعة التاجر المحفوظة، وما اختاره منها لكل طلب */
import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  foreignKey,
  integer,
  pgTable,
  primaryKey,
  smallint,
  text,
  unique,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { amount, createdAt, updatedAt } from "./columns.ts";
import { merchants } from "./merchants.ts";
import { shipments } from "./shipments.ts";

export const merchantGoods = pgTable(
  "merchant_goods",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    merchantId: integer("merchant_id")
      .notNull()
      .references(() => merchants.id),
    name: text("name").notNull(),
    price: amount("price"),
    /** المخفية لا تُختار لطلب جديد، ولا تُحذف لأن طلباتها السابقة تشير إليها */
    isActive: boolean("is_active").notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("merchant_goods_name").on(t.merchantId, t.name),
    unique("merchant_goods_id_merchant").on(t.id, t.merchantId),
    check("merchant_goods_price_positive", sql`${t.price} >= 0`),
  ],
);

export const shipmentGoods = pgTable(
  "shipment_goods",
  {
    shipmentId: bigint("shipment_id", { mode: "number" })
      .notNull()
      .references(() => shipments.id),
    goodId: integer("good_id").notNull(),
    merchantId: integer("merchant_id").notNull(),
    /** كما كان يوم الطلب. تغيير اسم البضاعة لا يغيّر ملصقاً طُبع */
    name: text("name").notNull(),
    count: integer("count").notNull(),
    /** ترتيب اختياره، وبه كُتب وصف الشحنة */
    position: smallint("position").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.shipmentId, t.goodId] }),
    foreignKey({
      name: "shipment_goods_of_merchant",
      columns: [t.goodId, t.merchantId],
      foreignColumns: [merchantGoods.id, merchantGoods.merchantId],
    }),
    check("shipment_goods_count_positive", sql`${t.count} > 0`),
  ],
);
