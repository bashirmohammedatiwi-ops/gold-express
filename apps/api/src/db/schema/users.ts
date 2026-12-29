/** الموظفون ودخولهم */
import { SCOPES } from "@dahab/shared";
import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  bigint,
  boolean,
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { branchCovers } from "./branch-covers.ts";
import { createdAt, instant, updatedAt } from "./columns.ts";
import { branches, regions, stations } from "./organization.ts";
import { parties } from "./parties.ts";
import { roleScopes } from "./roles.ts";

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().default(sql`uuidv7()`),
    fullName: text("full_name").notNull(),
    phone: text("phone").notNull().unique(),
    mustChangePassword: boolean("must_change_password").notNull().default(true),
    role: text("role").notNull(),
    scope: text("scope", { enum: SCOPES }).notNull(),
    regionId: integer("region_id").references(() => regions.id),
    branchId: integer("branch_id").references(() => branches.id),
    stationId: integer("station_id"),
    /** الجهة التي يعمل لديها، منفصلة عن الفرع الذي يعمل فيه. null للتاجر والشريك */
    employerId: integer("employer_id").references(() => parties.id),
    isActive: boolean("is_active").notNull().default(true),
    mfaEnabledAt: instant("mfa_enabled_at"),
    lastLoginAt: instant("last_login_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("users_branch_idx").on(t.branchId),
    index("users_region_idx").on(t.regionId),
    foreignKey({
      name: "users_station_in_branch",
      columns: [t.stationId, t.branchId],
      foreignColumns: [stations.id, stations.branchId],
    }),
    check(
      "users_scope_matches_place",
      sql`case ${t.scope}
        when 'company' then ${t.regionId} is null and ${t.branchId} is null
        when 'region' then ${t.regionId} is not null and ${t.branchId} is null
        when 'branch' then ${t.branchId} is not null and ${t.regionId} is null
        else false end`,
    ),
    foreignKey({
      name: "users_role_allows_scope",
      columns: [t.role, t.scope],
      foreignColumns: [roleScopes.role, roleScopes.scope],
    }),
  ],
);

/** أسرار الدخول منفصلة عن المستخدمين، ولا يقرؤها إلا modules/auth/secrets.ts */
export const userSecrets = pgTable("user_secrets", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id),
  passwordHash: text("password_hash").notNull(),
  /** من أصدر آخر كلمة مؤقتة. يبقى بعد تغييرها، لأن من أصدرها قد يكون هو من غيّرها */
  passwordIssuedBy: uuid("password_issued_by").references(() => users.id),
  /** سر التحقق بخطوتين، مشفر بمفتاح السيرفر */
  totpSecret: text("totp_secret"),
  /** آخر خطوة زمنية استُعملت، حتى لا يُقبل الرمز نفسه مرتين */
  totpLastStep: bigint("totp_last_step", { mode: "number" }),
  /** من أعاد ضبط الخطوتين آخر مرة. يبقى بعد تفعيلها للسبب نفسه */
  mfaResetBy: uuid("mfa_reset_by").references(() => users.id),
});

/** أجهزة أكمل صاحب الحساب الدخول منها، فلا يوقفه عنها تخمين غيره لكلمته */
export const knownDevices = pgTable(
  "known_devices",
  {
    id: uuid("id").primaryKey().default(sql`uuidv7()`),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    tokenHash: text("token_hash").notNull().unique(),
    lastUsedAt: instant("last_used_at").notNull().defaultNow(),
  },
  (t) => [index("known_devices_user_idx").on(t.userId)],
);

/** هاتف جديد لمندوب، ينتظر موافقة مديره ما دامت الرسائل مغلقة. لا يقرؤه إلا النظام */
export const deviceRequests = pgTable(
  "device_requests",
  {
    id: uuid("id").primaryKey().default(sql`uuidv7()`),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    /** بصمة رمز الجهاز. تُمحى حين تتبدل كلمته، فيُسأل عن الهاتف من جديد */
    tokenHash: text("token_hash").unique(),
    userAgent: text("user_agent"),
    askedAt: instant("asked_at").notNull().defaultNow(),
    decidedAt: instant("decided_at"),
    decidedBy: uuid("decided_by").references(() => users.id),
    isApproved: boolean("is_approved"),
  },
  (t) => [
    index("device_requests_user_idx").on(t.userId),
    check(
      "device_requests_decision_check",
      sql`(${t.decidedAt} is null) = (${t.isApproved} is null) and (${t.decidedAt} is null) = (${t.decidedBy} is null)`,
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
    /** لا تعمل الجلسة قبل أن يوافق المدير على هاتفها */
    deviceRequestId: uuid("device_request_id").references(() => deviceRequests.id),
    /** التغطية التي اختار أن يعمل بها. فارغ لعمله الأصلي */
    coverId: integer("cover_id").references((): AnyPgColumn => branchCovers.id),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

/** عدّاد المحاولات الفاشلة، يعمل على الرقم سواء كان له حساب أم لا */
export const loginThrottle = pgTable("login_throttle", {
  key: text("key").primaryKey(),
  failures: integer("failures").notNull(),
  since: instant("since").notNull().defaultNow(),
  lastAt: instant("last_at").notNull().defaultNow(),
});

/** عدد طلبات كل مستخدم في الدقيقة الحالية، من موظفينا أو من فريق تاجر */
export const rateCounters = pgTable("rate_counters", {
  userId: uuid("user_id").primaryKey(),
  hits: integer("hits").notNull().default(1),
  since: instant("since").notNull().defaultNow(),
});
