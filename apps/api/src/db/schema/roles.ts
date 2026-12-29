/** الأدوار كبيانات: ما يفعله كل دور، وأين يصح، ومن يمنح */
import { type Permission, SCOPES, type Scope } from "@dahab/shared";
import { boolean, jsonb, pgTable, primaryKey, text } from "drizzle-orm/pg-core";
import { createdAt, updatedAt } from "./columns.ts";

/** ما عرضته آخر نسخة لهذا الدور */
export interface OfferedRole {
  label: string;
  hint: string;
  permissions: Permission[];
  grants: string[];
  scopes: Scope[];
}

export const roles = pgTable("roles", {
  key: text("key").primaryKey(),
  label: text("label").notNull().unique(),
  hint: text("hint").notNull(),
  permissions: text("permissions").array().$type<Permission[]>().notNull(),
  grants: text("grants").array().notNull(),
  requiresMfa: boolean("requires_mfa").notNull(),
  /** للأدوار الأصلية وحدها. منه يعرف الترحيل ما الجديد في نسخته، وما نقصته الإدارة عمداً */
  offered: jsonb("offered").$type<OfferedRole>(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/** النطاقات المسموحة لكل دور. المستخدم مرتبط بها بمفتاح، فلا يحمل أحد دوراً بنطاق لا يناسبه */
export const roleScopes = pgTable(
  "role_scopes",
  {
    role: text("role")
      .notNull()
      .references(() => roles.key),
    scope: text("scope", { enum: SCOPES }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.role, t.scope] })],
);
