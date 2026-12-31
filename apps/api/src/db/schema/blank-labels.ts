import { foreignKey, index, integer, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { createdAt, instant } from "./columns.ts";
import { merchantMembers } from "./merchant-team.ts";
import { merchants, stores } from "./merchants.ts";

/** رقم من تسلسل الشحنات، قبل أن نعرف الزبون. لا يُعاد إلى المخزون بعد إلغاء الشحنة. */
export const blankLabels = pgTable(
  "merchant_blank_labels",
  {
    number: text("number").primaryKey(),
    batch: uuid("batch").notNull(),
    merchantId: integer("merchant_id")
      .notNull()
      .references(() => merchants.id),
    storeId: integer("store_id"),
    issuedBy: integer("issued_by").notNull(),
    createdAt: createdAt(),
    usedAt: instant("used_at"),
  },
  (t) => [
    index("blank_label_batch").on(t.issuedBy, t.batch),
    /** آخر دفعاته بلا قراءة كل ما طبعه منذ بدأ */
    index("blank_label_latest").on(t.issuedBy, t.createdAt, t.batch),
    foreignKey({
      name: "blank_label_issuer",
      columns: [t.issuedBy, t.merchantId],
      foreignColumns: [merchantMembers.id, merchantMembers.merchantId],
    }),
    foreignKey({
      name: "blank_label_store",
      columns: [t.storeId, t.merchantId],
      foreignColumns: [stores.id, stores.merchantId],
    }),
  ],
);
