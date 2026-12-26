/** شحنة كتبها موظف تاجر بلا إنترنت، ووصلت بعد أن خرج من عمله. ينشئها صاحب الحساب أو يحذفها */
import type { ownShipmentBody } from "@dahab/shared";
import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { z } from "zod";
import { instant } from "./columns.ts";
import { merchantMembers } from "./merchant-team.ts";

export const lateShipments = pgTable(
  "late_shipments",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    /** رقم الطلب من هاتفه. يصير رقم إنشاء الشحنة، فلا تُنشأ مرتين */
    requestId: uuid("request_id").notNull(),
    merchantId: integer("merchant_id").notNull(),
    memberId: integer("member_id").notNull(),
    /** بيانات الزبون تُمسح مع القرار، ويبقى السطر فلا تعود إذا أرسلها الهاتف ثانية */
    fields: jsonb("fields").$type<Omit<z.output<typeof ownShipmentBody>, "requestId">>(),
    /** بساعة هاتفه */
    writtenAt: instant("written_at").notNull(),
    arrivedAt: instant("arrived_at").notNull().defaultNow(),
    decision: text("decision", { enum: ["created", "deleted", "expired"] }),
    decidedAt: instant("decided_at"),
  },
  (t) => [
    uniqueIndex("late_shipments_request").on(t.requestId),
    index("late_shipments_waiting_idx")
      .on(t.merchantId, t.memberId)
      .where(sql`${t.decision} is null`),
    // الموظف للتاجر نفسه
    foreignKey({
      name: "late_shipments_member",
      columns: [t.memberId, t.merchantId],
      foreignColumns: [merchantMembers.id, merchantMembers.merchantId],
    }),
    check(
      "late_shipments_decided_once",
      sql`(${t.decision} is null) = (${t.decidedAt} is null) and (${t.decision} is null) = (${t.fields} is not null)`,
    ),
  ],
);
