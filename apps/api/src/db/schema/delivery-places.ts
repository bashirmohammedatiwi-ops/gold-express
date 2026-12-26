/** أين كان المندوب عندما سلّم كل شحنة. بها يُعرف مكان الزبون في المرة القادمة */
import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  doublePrecision,
  index,
  integer,
  pgTable,
  text,
  uuid,
} from "drizzle-orm/pg-core";
import { instant } from "./columns.ts";
import { areas } from "./merchants.ts";
import { shipments } from "./shipments.ts";
import { users } from "./users.ts";

export const deliveryPlaces = pgTable(
  "delivery_places",
  {
    shipmentId: bigint("shipment_id", { mode: "number" })
      .primaryKey()
      .references(() => shipments.id),
    courierId: uuid("courier_id")
      .notNull()
      .references(() => users.id),
    at: instant("at").notNull(),
    phone: text("phone").notNull(),
    areaId: integer("area_id").references(() => areas.id),
    /** null: لم يعطِ الهاتف موقعه */
    lat: doublePrecision("lat"),
    lng: doublePrecision("lng"),
    /** بُعده عن آخر مكان أكده الزبون برمزه في المنطقة نفسها. null إذا لم نعرفه قبلها */
    meters: integer("meters"),
    hasCode: boolean("has_code").notNull(),
  },
  (t) => [
    check("delivery_places_both", sql`(${t.lat} is null) = (${t.lng} is null)`),
    check("delivery_places_meters", sql`${t.meters} is null or ${t.lat} is not null`),
    // مكان الزبون: آخر ما أكده برمزه
    index("delivery_places_known_idx")
      .on(t.phone, t.areaId, t.at)
      .where(sql`${t.hasCode} and ${t.lat} is not null`),
    index("delivery_places_courier_idx").on(t.courierId, t.at),
  ],
);
