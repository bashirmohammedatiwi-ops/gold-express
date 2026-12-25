/** سجل التغييرات */

import { AUDIT_ACTION_CODES } from "@dahab/shared";
import { sql } from "drizzle-orm";
import {
  bigint,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  uuid,
} from "drizzle-orm/pg-core";
import { instant } from "./columns.ts";
import { branches, regions } from "./organization.ts";
import { users } from "./users.ts";

/** يُضاف إليه فقط. منع التعديل والحذف مفروض في قاعدة البيانات */
export const auditLog = pgTable(
  "audit_log",
  {
    id: bigint("id", { mode: "number" }).notNull().generatedAlwaysAsIdentity(),
    at: instant("at").notNull().defaultNow(),
    actorId: uuid("actor_id").references(() => users.id),
    actorName: text("actor_name"),
    action: text("action", { enum: AUDIT_ACTION_CODES }).notNull(),
    entityId: text("entity_id"),
    entityLabel: text("entity_label"),
    regionId: integer("region_id").references(() => regions.id),
    branchId: integer("branch_id").references(() => branches.id),
    before: jsonb("before").$type<Record<string, unknown>>(),
    after: jsonb("after").$type<Record<string, unknown>>(),
    ip: text("ip"),
    userAgent: text("user_agent"),
  },
  (t) => [
    // مقسم حسب الشهر، والتقسيم يشترط أن يدخل عموده في المفتاح
    primaryKey({ columns: [t.id, t.at] }),
    index("audit_log_branch_idx").on(t.branchId, t.id.desc()),
    index("audit_log_actor_idx").on(t.actorId, t.id.desc()),
    index("audit_log_region_idx").on(t.regionId, t.id.desc()),
    index("audit_log_entity_idx").on(t.entityId, t.id.desc()),
    index("audit_log_mfa_resets_idx").on(t.at).where(sql`${t.action} = 'user.mfa_reset'`),
  ],
);
