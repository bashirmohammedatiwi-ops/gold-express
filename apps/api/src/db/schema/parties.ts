/** الجهات: من يملك الفروع ومن يعمل عنده الموظفون. اليوم جهة واحدة هي الشركة */
import { sql } from "drizzle-orm";
import { check, index, integer, pgTable, text } from "drizzle-orm/pg-core";
import { createdAt, instant } from "./columns.ts";
import { branches } from "./organization.ts";

export const parties = pgTable("parties", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  name: text("name").notNull().unique(),
  kind: text("kind", { enum: ["company"] }).notNull(),
  createdAt: createdAt(),
});

/**
 * من يملك كل فرع ومتى. اقرأ المالك من هنا دائماً، ولا تفترض في الكود أنه الشركة.
 * مالك واحد في كل وقت، يفرضه القيد branch_ownerships_no_overlap في ترحيل الدوال.
 */
export const branchOwnerships = pgTable(
  "branch_ownerships",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    branchId: integer("branch_id")
      .notNull()
      .references(() => branches.id),
    partyId: integer("party_id")
      .notNull()
      .references(() => parties.id),
    startsAt: instant("starts_at").notNull().defaultNow(),
    endsAt: instant("ends_at"),
  },
  (t) => [
    index("branch_ownerships_party_idx").on(t.partyId),
    check("branch_ownerships_period", sql`${t.endsAt} > ${t.startsAt}`),
  ],
);
