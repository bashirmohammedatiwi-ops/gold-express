import { AUDIT_ACTION_CODES, GOVERNORATE_CODES, ROLES, SCOPES } from "@dahab/shared";
import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

const instant = (name: string) => timestamp(name, { withTimezone: true });
const createdAt = () => instant("created_at").notNull().defaultNow();
const updatedAt = () =>
  instant("updated_at")
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());

export const regions = pgTable("regions", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  name: text("name").notNull().unique(),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const branches = pgTable(
  "branches",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    code: text("code").notNull().unique(),
    name: text("name").notNull().unique(),
    governorate: text("governorate", { enum: GOVERNORATE_CODES }).notNull(),
    regionId: integer("region_id").references(() => regions.id),
    phone: text("phone"),
    address: text("address"),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("branches_region_idx").on(t.regionId)],
);

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().default(sql`uuidv7()`),
    fullName: text("full_name").notNull(),
    phone: text("phone").notNull().unique(),
    passwordHash: text("password_hash").notNull(),
    mustChangePassword: boolean("must_change_password").notNull().default(true),
    role: text("role", { enum: ROLES }).notNull(),
    scope: text("scope", { enum: SCOPES }).notNull(),
    regionId: integer("region_id").references(() => regions.id),
    branchId: integer("branch_id").references(() => branches.id),
    isActive: boolean("is_active").notNull().default(true),
    /** سر التحقق بخطوتين، مشفر بمفتاح السيرفر */
    totpSecret: text("totp_secret"),
    /** آخر خطوة زمنية استُعملت، حتى لا يُقبل الرمز نفسه مرتين */
    totpLastStep: bigint("totp_last_step", { mode: "number" }),
    mfaEnabledAt: instant("mfa_enabled_at"),
    lastLoginAt: instant("last_login_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("users_branch_idx").on(t.branchId),
    index("users_region_idx").on(t.regionId),
    check(
      "users_scope_matches_place",
      sql`case ${t.scope}
        when 'company' then ${t.regionId} is null and ${t.branchId} is null
        when 'region' then ${t.regionId} is not null and ${t.branchId} is null
        when 'branch' then ${t.branchId} is not null and ${t.regionId} is null
        else false end`,
    ),
  ],
);

export const recoveryCodes = pgTable(
  "recovery_codes",
  {
    id: uuid("id").primaryKey().default(sql`uuidv7()`),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    codeHash: text("code_hash").notNull(),
    usedAt: instant("used_at"),
  },
  (t) => [uniqueIndex("recovery_codes_user_code").on(t.userId, t.codeHash)],
);

export const sessions = pgTable(
  "sessions",
  {
    id: uuid("id").primaryKey().default(sql`uuidv7()`),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    /** بصمة الرمز فقط. الرمز نفسه موجود في متصفح المستخدم وحده */
    tokenHash: text("token_hash").notNull().unique(),
    mfaPassedAt: instant("mfa_passed_at"),
    ip: text("ip"),
    userAgent: text("user_agent"),
    createdAt: createdAt(),
    lastSeenAt: instant("last_seen_at").notNull().defaultNow(),
    expiresAt: instant("expires_at").notNull(),
    revokedAt: instant("revoked_at"),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

/** عدّاد المحاولات الفاشلة، يعمل على الرقم سواء كان له حساب أم لا */
export const loginThrottle = pgTable("login_throttle", {
  key: text("key").primaryKey(),
  failures: integer("failures").notNull(),
  since: instant("since").notNull().defaultNow(),
});

/** يُضاف إليه فقط. منع التعديل والحذف مفروض في قاعدة البيانات */
export const auditLog = pgTable(
  "audit_log",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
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
    index("audit_log_branch_idx").on(t.branchId, t.id.desc()),
    index("audit_log_actor_idx").on(t.actorId, t.id.desc()),
  ],
);
