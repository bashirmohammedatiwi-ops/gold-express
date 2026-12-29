/** سجل التغييرات */
import { AUDIT_ACTION_CODES } from "@dahab/shared";
import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  bigint,
  index,
  integer,
  jsonb,
  pgTable,
  pgView,
  primaryKey,
  text,
  uuid,
} from "drizzle-orm/pg-core";
import { coverId } from "./branch-covers.ts";
import { instant } from "./columns.ts";
import { merchantMembers } from "./merchant-team.ts";
import { merchants } from "./merchants.ts";
import { branches, regions } from "./organization.ts";
import { users } from "./users.ts";

/**
 * ما يُبحث عنه داخل السطر: أسماء ما تغيّر، وأرقام الشحنات التي يذكرها. دالة في القاعدة حتى تُفهرس،
 * ويكتبها الاستعلام كما كُتبت في الفهرس.
 */
export const auditTerms = (
  t: Record<"entityId" | "entityLabel" | "before" | "after", AnyPgColumn>,
) => sql`audit_terms(${t.entityId}, ${t.entityLabel}, ${t.before}, ${t.after})`;

/** يُضاف إليه فقط. منع التعديل والحذف مفروض في قاعدة البيانات */
export const auditLog = pgTable(
  "audit_log",
  {
    id: bigint("id", { mode: "number" }).notNull().generatedAlwaysAsIdentity(),
    at: instant("at").notNull().defaultNow(),
    actorId: uuid("actor_id").references(() => users.id),
    actorName: text("actor_name"),
    action: text("action", { enum: AUDIT_ACTION_CODES }).notNull(),
    /** ما فعله موظف التاجر، أو فعلناه نحن في فريقه. منه يقرأ صاحب الحساب سجل فريقه */
    merchantId: integer("merchant_id").references(() => merchants.id),
    memberId: integer("member_id").references(() => merchantMembers.id),
    entityId: text("entity_id"),
    entityLabel: text("entity_label"),
    regionId: integer("region_id").references(() => regions.id),
    branchId: integer("branch_id").references(() => branches.id),
    before: jsonb("before").$type<Record<string, unknown>>(),
    after: jsonb("after").$type<Record<string, unknown>>(),
    ip: text("ip"),
    userAgent: text("user_agent"),
    coverId: coverId(),
  },
  (t) => [
    // مقسم حسب الشهر، والتقسيم يشترط أن يدخل عموده في المفتاح
    primaryKey({ columns: [t.id, t.at] }),
    index("audit_log_branch_idx").on(t.branchId, t.id.desc()),
    index("audit_log_actor_idx").on(t.actorId, t.id.desc()),
    index("audit_log_merchant_idx")
      .on(t.merchantId, t.id.desc())
      .where(sql`${t.merchantId} is not null`),
    index("audit_log_region_idx").on(t.regionId, t.id.desc()),
    index("audit_log_entity_idx").on(t.entityId, t.id.desc()),
    // الأحدث أولاً بعد هذين: يُقرآن من آخرهما، فلا يُرتب شيء
    index("audit_log_action_idx").on(t.action, t.at, t.id),
    index("audit_log_at_idx").on(t.at, t.id),
    index("audit_log_terms_idx").using("gin", auditTerms(t)),
    index("audit_log_mfa_resets_idx").on(t.at).where(sql`${t.action} = 'user.mfa_reset'`),
  ],
);

/**
 * السجل كما يراه من يسأل، بشروط سياسته حرفاً حرفاً. البحث داخل السطر دالة، والقاعدة لا تستعمل
 * فهرسها قبل شروط السياسة، فتقرأ السجل كله: نصف دقيقة لرقم شحنة. القراءة من هنا بفهرسها.
 */
export const auditEntries = pgView("audit_entries", {
  id: bigint("id", { mode: "number" }).notNull(),
  at: instant("at").notNull(),
  actorId: uuid("actor_id"),
  actorName: text("actor_name"),
  action: text("action", { enum: AUDIT_ACTION_CODES }).notNull(),
  entityId: text("entity_id"),
  entityLabel: text("entity_label"),
  regionId: integer("region_id"),
  branchId: integer("branch_id"),
  before: jsonb("before").$type<Record<string, unknown>>(),
  after: jsonb("after").$type<Record<string, unknown>>(),
  ip: text("ip"),
  coverId: integer("cover_id"),
}).existing();
