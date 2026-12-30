/** ما يخص رابط الزبون في شحنته: الموقع الذي أرسله أو كتبه متجره، ومحاولات كتابة آخر هاتفه */
import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  doublePrecision,
  index,
  integer,
  pgTable,
  smallint,
} from "drizzle-orm/pg-core";
import { instant } from "./columns.ts";
import { shipments } from "./shipments.ts";

/** الصف يُكتب عند أول حاجة إليه، فأغلب الشحنات بلا صف */
export const trackingLinks = pgTable(
  "tracking_links",
  {
    shipmentId: bigint("shipment_id", { mode: "number" })
      .primaryKey()
      .references(() => shipments.id),
    lat: doublePrecision("lat"),
    lng: doublePrecision("lng"),
    /** دقة هاتفه بالأمتار */
    accuracy: integer("accuracy"),
    placedAt: instant("placed_at"),
    /** كتبه نظام التاجر عند الإنشاء. موقع الزبون من هاتفه يحل محله */
    fromMerchant: boolean("from_merchant").notNull().default(false),
    /** متتالية. الصحيحة تعيدها صفراً */
    wrongTries: smallint("wrong_tries").notNull().default(0),
  },
  (t) => [
    index("tracking_links_placed_idx").on(t.placedAt).where(sql`${t.placedAt} is not null`),
    check(
      "tracking_links_place",
      sql`num_nonnulls(${t.lat}, ${t.lng}, ${t.accuracy}, ${t.placedAt}) in (0, 4)`,
    ),
  ],
);
