/** دخول التاجر وموظفيه. منفصل عن users: لا جلسة ولا صلاحية تعبر من جهة إلى الأخرى */
import { type Governorate, MEMBER_JOBS, type OptionalPower } from "@dahab/shared";
import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  boolean,
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { amount, createdAt, instant } from "./columns.ts";
import { merchants, stores } from "./merchants.ts";
import { branches } from "./organization.ts";
import { users } from "./users.ts";

/** شخص واحد لكل هاتف، ولو عمل عند عدة تجار. لا يقرؤه إلا النظام */
export const merchantPeople = pgTable("merchant_people", {
  id: uuid("id").primaryKey().default(sql`uuidv7()`),
  phone: text("phone").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  /** وصله رمز على هذا الرقم. من دخل بكلمة أعطاه إياها غيره لم يثبته */
  phoneProvenAt: instant("phone_proven_at"),
  /** الكلمة أعطاه إياها غيره: يبدلها عند أول دخول، ولا تعمل بعد هذا الوقت */
  temporaryUntil: instant("temporary_until"),
  /** تطبيق المصادقة لصاحب الحساب. السر مشفر، وآخر خطوة قُبلت لا تُقبل ثانية */
  totpSecret: text("totp_secret"),
  totpLastStep: integer("totp_last_step"),
  /** متى عُرض عليه السر. من خرج إلى تطبيق المصادقة ورجع يجد السر نفسه */
  totpShownAt: instant("totp_shown_at"),
  totpConfirmedAt: instant("totp_confirmed_at"),
  createdAt: createdAt(),
});

/** عمل شخص عند تاجر. يبدأ دعوة بلا شخص، ولا يُحذف بعد إيقافه */
export const merchantMembers = pgTable(
  "merchant_members",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    merchantId: integer("merchant_id")
      .notNull()
      .references(() => merchants.id),
    personId: uuid("person_id").references(() => merchantPeople.id),
    fullName: text("full_name").notNull(),
    /** فارغ لمفتاح الربط: يعمل كموظف، ولا يدخل به شخص */
    phone: text("phone"),
    job: text("job", { enum: MEMBER_JOBS }).notNull(),
    powers: text("powers").array().$type<OptionalPower[]>().notNull(),
    allStores: boolean("all_stores").notNull(),
    /** يرى الشحنات التي أنشأها هو فقط */
    onlyOwn: boolean("only_own").notNull().default(false),
    /** زبائن هذه المحافظات وحدها. فارغة: كلها */
    governorates: text("governorates").array().$type<Governorate[]>().notNull().default([]),
    discountPerShipment: amount("discount_per_shipment").notNull(),
    discountPerDay: amount("discount_per_day").notNull(),
    inviteEndsAt: instant("invite_ends_at"),
    joinedAt: instant("joined_at"),
    lastSeenAt: instant("last_seen_at"),
    stoppedAt: instant("stopped_at"),
    stopReason: text("stop_reason", { enum: ["team", "support", "idle"] }),
    /** من فريق التاجر. غيره لا يعيد من أوقفه، إلا صاحب الحساب */
    stoppedBy: integer("stopped_by").references((): AnyPgColumn => merchantMembers.id),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("merchant_members_phone").on(t.merchantId, t.phone),
    uniqueIndex("merchant_members_owner").on(t.merchantId).where(sql`${t.job} = 'owner'`),
    index("merchant_members_person_idx").on(t.personId),
    index("merchant_members_by_phone_idx").on(t.phone),
    unique("merchant_members_id_merchant").on(t.id, t.merchantId),
    check(
      "merchant_members_joined_as_someone",
      sql`(${t.joinedAt} is null) = (${t.personId} is null)`,
    ),
    check(
      "merchant_members_key_is_no_person",
      sql`${t.phone} is not null
        or (${t.personId} is null and ${t.inviteEndsAt} is null and ${t.job} <> 'owner')`,
    ),
    check(
      "merchant_members_stop_has_reason",
      sql`(${t.stoppedAt} is null) = (${t.stopReason} is null)`,
    ),
    // المال للحساب كله، ومن يضيف موظفاً قد يعطيه ما لا يراه هو
    check(
      "merchant_members_part_has_limits",
      sql`cardinality(${t.governorates}) = 0
        or (${t.job} <> 'owner' and not ${t.powers} && array['money.use', 'team.manage'])`,
    ),
    check(
      "merchant_members_money_covers_all",
      sql`${t.allStores} or not 'money.use' = any (${t.powers})`,
    ),
  ],
);

export const merchantMemberStores = pgTable(
  "merchant_member_stores",
  {
    memberId: integer("member_id").notNull(),
    storeId: integer("store_id").notNull(),
    merchantId: integer("merchant_id").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.memberId, t.storeId] }),
    // الموظف والمتجر للتاجر نفسه
    foreignKey({
      name: "merchant_member_stores_member",
      columns: [t.memberId, t.merchantId],
      foreignColumns: [merchantMembers.id, merchantMembers.merchantId],
    }),
    foreignKey({
      name: "merchant_member_stores_store",
      columns: [t.storeId, t.merchantId],
      foreignColumns: [stores.id, stores.merchantId],
    }),
  ],
);

export const merchantDevices = pgTable(
  "merchant_devices",
  {
    id: uuid("id").primaryKey().default(sql`uuidv7()`),
    personId: uuid("person_id")
      .notNull()
      .references(() => merchantPeople.id),
    tokenHash: text("token_hash").notNull().unique(),
    userAgent: text("user_agent"),
    /** null: يُدخل منه. غير ذلك جهاز عرف الكلمة والرموز مطفأة، وينتظر صاحب الحساب أو رفضه */
    pending: text("pending", { enum: ["waiting", "refused"] }),
    lastUsedAt: instant("last_used_at").notNull().defaultNow(),
  },
  (t) => [
    index("merchant_devices_person_idx").on(t.personId),
    check("merchant_devices_pending", sql`${t.pending} in ('waiting', 'refused')`),
  ],
);

export const merchantSessions = pgTable(
  "merchant_sessions",
  {
    id: uuid("id").primaryKey().default(sql`uuidv7()`),
    personId: uuid("person_id")
      .notNull()
      .references(() => merchantPeople.id),
    deviceId: uuid("device_id")
      .notNull()
      .references(() => merchantDevices.id, { onDelete: "cascade" }),
    /** التاجر الذي يعمل عنده الآن. null حتى يختار */
    memberId: integer("member_id").references(() => merchantMembers.id),
    tokenHash: text("token_hash").notNull().unique(),
    lastSeenAt: instant("last_seen_at").notNull().defaultNow(),
    expiresAt: instant("expires_at").notNull(),
  },
  (t) => [
    index("merchant_sessions_person_idx").on(t.personId),
    index("merchant_sessions_member_idx").on(t.memberId),
    index("merchant_sessions_device_idx").on(t.deviceId),
  ],
);

/** ما يُطلب له رمز. لكل غرض رمزه، فلا يفتح أحدها باب الآخر */
export const CODE_PURPOSES = [
  "password",
  "device",
  "owner_action",
  "shipment_change",
  "amount_change",
  "new_phone",
  "carrier_password",
  "carrier_device",
] as const;

/** رموز تصل الهاتف برسالة. آخر رمز لكل غرض هو الصالح وحده */
export const phoneCodes = pgTable(
  "phone_codes",
  {
    phone: text("phone").notNull(),
    purpose: text("purpose", { enum: CODE_PURPOSES }).notNull(),
    codeHash: text("code_hash").notNull(),
    tries: integer("tries").notNull().default(0),
    expiresAt: instant("expires_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.phone, t.purpose] })],
);

/** رقم عندنا موظف وعند تاجر معاً. لا يُضاف في الجهة الثانية حتى تقرر الإدارة العامة */
export const phoneClashes = pgTable(
  "phone_clashes",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    phone: text("phone").notNull(),
    /** الجهة التي طُلبت إضافته إليها */
    side: text("side", { enum: ["staff", "merchant"] }).notNull(),
    fullName: text("full_name").notNull(),
    merchantId: integer("merchant_id").references(() => merchants.id),
    branchId: integer("branch_id").references(() => branches.id),
    askedByName: text("asked_by_name").notNull(),
    askedAt: instant("asked_at").notNull().defaultNow(),
    isAllowed: boolean("is_allowed"),
    note: text("note"),
    decidedBy: uuid("decided_by").references(() => users.id),
    decidedByName: text("decided_by_name"),
    decidedAt: instant("decided_at"),
  },
  (t) => [
    // القرار للتاجر الذي طلب وحده. ومن جهتنا طلب واحد للرقم
    unique("phone_clashes_asker").on(t.phone, t.side, t.merchantId).nullsNotDistinct(),
    index("phone_clashes_waiting_idx").on(t.id).where(sql`${t.isAllowed} is null`),
  ],
);
