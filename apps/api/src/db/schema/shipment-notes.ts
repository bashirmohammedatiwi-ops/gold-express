/** ملاحظة موظفينا على شحنة. في جدول وحدها، فلا يحملها سطر الشحنة إلى التاجر أو الملصق */
import { bigint, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { instant } from "./columns.ts";
import { shipments } from "./shipments.ts";
import { users } from "./users.ts";

export const shipmentNotes = pgTable("shipment_notes", {
  shipmentId: bigint("shipment_id", { mode: "number" })
    .primaryKey()
    .references(() => shipments.id),
  note: text("note"),
  updatedBy: uuid("updated_by")
    .notNull()
    .references(() => users.id),
  updatedAt: instant("updated_at").notNull(),
});
