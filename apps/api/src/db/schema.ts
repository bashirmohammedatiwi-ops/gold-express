import {
  AUDIT_ACTION_CODES,
  DIRECTIONS,
  EVENT_TYPES,
  FAILURE_REASON_CODES,
  GOVERNORATE_CODES,
  HOLDER_TYPES,
  ROLE_SCOPES,
  ROLES,
  SCOPES,
  STATION_KINDS,
  STATUSES,
} from "@dahab/shared";
import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  bigint,
  boolean,
  check,
  date,
  doublePrecision,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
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

/** القاعدة ترفض دوراً بنطاق لا يناسبه، ومصدر القائمة access.ts */
const roleScopeRule = (role: AnyPgColumn, scope: AnyPgColumn) => {
  const allowed = ROLES.map(
    (name) => `when '${name}' then '{${ROLE_SCOPES[name].join(",")}}'::text[]`,
  );
  return sql`${scope} = any (case ${role} ${sql.raw(allowed.join(" "))} else '{}'::text[] end)`;
};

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

/** المحطة نقطة استلام أو مركز فرز تابع لفرع. لا تحاسب أحداً */
export const stations = pgTable(
  "stations",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    branchId: integer("branch_id")
      .notNull()
      .references(() => branches.id),
    name: text("name").notNull(),
    kind: text("kind", { enum: STATION_KINDS }).notNull(),
    address: text("address"),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("stations_branch_name").on(t.branchId, t.name),
    // هدف المفتاح المركب الذي يضمن أن محطة الموظف من فرعه نفسه
    unique("stations_id_branch").on(t.id, t.branchId),
  ],
);

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().default(sql`uuidv7()`),
    fullName: text("full_name").notNull(),
    phone: text("phone").notNull().unique(),
    mustChangePassword: boolean("must_change_password").notNull().default(true),
    role: text("role", { enum: ROLES }).notNull(),
    scope: text("scope", { enum: SCOPES }).notNull(),
    regionId: integer("region_id").references(() => regions.id),
    branchId: integer("branch_id").references(() => branches.id),
    stationId: integer("station_id"),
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
    check("users_role_matches_scope", roleScopeRule(t.role, t.scope)),
  ],
);

/** أسرار الدخول منفصلة عن المستخدمين، ولا يقرؤها إلا modules/secrets.ts */
export const userSecrets = pgTable("user_secrets", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id),
  passwordHash: text("password_hash").notNull(),
  /** من أصدر الكلمة المؤقتة التي لم يغيرها صاحبها بعد */
  passwordIssuedBy: uuid("password_issued_by").references(() => users.id),
  /** سر التحقق بخطوتين، مشفر بمفتاح السيرفر */
  totpSecret: text("totp_secret"),
  /** آخر خطوة زمنية استُعملت، حتى لا يُقبل الرمز نفسه مرتين */
  totpLastStep: bigint("totp_last_step", { mode: "number" }),
  /** من أعاد ضبط الخطوتين ولم يفعّلها صاحبها بعد */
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
  lastAt: instant("last_at").notNull().defaultNow(),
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
    index("audit_log_region_idx").on(t.regionId, t.id.desc()),
    index("audit_log_entity_idx").on(t.entityId, t.id.desc()),
    index("audit_log_mfa_resets_idx").on(t.at).where(sql`${t.action} = 'user.mfa_reset'`),
  ],
);

// ─── الخطوة 2: المناطق والتجار والأسعار والشحنات ───
export const areas = pgTable(
  "areas",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    governorate: text("governorate", { enum: GOVERNORATE_CODES }).notNull(),
    name: text("name").notNull(),
    isCenter: boolean("is_center").notNull(),
    /** الفرع الذي يوصل إلى هذه المنطقة */
    branchId: integer("branch_id")
      .notNull()
      .references(() => branches.id),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("areas_governorate_name").on(t.governorate, t.name)],
);

export const priceLists = pgTable("price_lists", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  name: text("name").notNull().unique(),
  createdAt: createdAt(),
});

export const merchants = pgTable(
  "merchants",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    name: text("name").notNull(),
    phone: text("phone").notNull().unique(),
    /** الفرع الذي سجّله، وهو من يحاسبه */
    branchId: integer("branch_id")
      .notNull()
      .references(() => branches.id),
    priceListId: integer("price_list_id").references(() => priceLists.id),
    address: text("address"),
    goodsType: text("goods_type"),
    allowOpen: boolean("allow_open").notNull().default(false),
    isActive: boolean("is_active").notNull().default(true),
    stopReason: text("stop_reason"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("merchants_branch_idx").on(t.branchId)],
);

const amount = (name: string) => bigint(name, { mode: "number" });

/** لا يُعدَّل سعر موجود، بل يُضاف سعر جديد بتاريخ بداية، فتبقى الشحنات القديمة على سعرها */
export const prices = pgTable(
  "prices",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    merchantId: integer("merchant_id").references(() => merchants.id),
    priceListId: integer("price_list_id").references(() => priceLists.id),
    originBranchId: integer("origin_branch_id").references(() => branches.id),
    governorate: text("governorate", { enum: GOVERNORATE_CODES }).notNull(),
    isCenter: boolean("is_center").notNull(),
    fee: amount("fee"),
    effectiveFrom: instant("effective_from").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("prices_lookup_idx").on(t.governorate, t.isCenter, t.merchantId, t.priceListId),
    check("prices_one_owner", sql`${t.merchantId} is null or ${t.priceListId} is null`),
    check("prices_fee_positive", sql`${t.fee} >= 0`),
  ],
);

/** قياس أداء داخلي، لا يدخل الدفتر ولا يصير ديناً بين الفروع */
export const feeShares = pgTable(
  "fee_shares",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    /** فرع التوصيل. null هو الافتراضي */
    branchId: integer("branch_id").references(() => branches.id),
    isCenter: boolean("is_center").notNull(),
    destinationShare: amount("destination_share").notNull(),
    effectiveFrom: instant("effective_from").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("fee_shares_lookup_idx").on(t.isCenter, t.branchId),
    check("fee_shares_positive", sql`${t.destinationShare} >= 0`),
  ],
);

export const shipments = pgTable(
  "shipments",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    number: text("number").notNull().unique(),
    /** عشوائي وطويل، لأن رقم الشحنة متسلسل ويمكن تخمينه */
    trackingToken: text("tracking_token").notNull(),
    merchantId: integer("merchant_id")
      .notNull()
      .references(() => merchants.id),
    /** نسخة من الاسم، لأن فرع الوجهة لا يرى ملف تاجر فرع آخر */
    merchantName: text("merchant_name").notNull(),
    reference: text("reference"),

    recipientName: text("recipient_name"),
    recipientPhone: text("recipient_phone").notNull(),
    recipientPhone2: text("recipient_phone2"),
    governorate: text("governorate", { enum: GOVERNORATE_CODES }).notNull(),
    areaId: integer("area_id").references(() => areas.id),
    address: text("address").notNull(),

    codAmount: amount("cod_amount").notNull(),
    declaredValue: amount("declared_value"),
    pieces: integer("pieces").notNull(),
    description: text("description"),
    notes: text("notes"),
    allowOpen: boolean("allow_open").notNull(),

    /** تُثبَّت عند الإنشاء. فارغة فقط إذا لم تُحدد المنطقة بعد */
    fee: amount("fee"),
    /** ما يُحسب منها لأداء فرع التوصيل، والباقي لأداء فرع المصدر */
    destinationShare: amount("destination_share"),

    status: text("status", { enum: STATUSES }).notNull().default("new"),
    direction: text("direction", { enum: DIRECTIONS }).notNull().default("forward"),
    originBranchId: integer("origin_branch_id")
      .notNull()
      .references(() => branches.id),
    destinationBranchId: integer("destination_branch_id").references(() => branches.id),
    currentBranchId: integer("current_branch_id")
      .notNull()
      .references(() => branches.id),
    nextBranchId: integer("next_branch_id").references(() => branches.id),
    /** المحطة الموجودة فيها داخل الفرع، إن عُرفت */
    stationId: integer("station_id").references(() => stations.id),

    holderType: text("holder_type", { enum: HOLDER_TYPES }).notNull().default("merchant"),
    holderUserId: uuid("holder_user_id").references(() => users.id),
    holderName: text("holder_name"),
    /** آخر مندوب خرج بها، ليعود إليه المبلغ إذا صُحح التسليم */
    courierId: uuid("courier_id").references(() => users.id),
    courierName: text("courier_name"),

    attempts: integer("attempts").notNull().default(0),
    failureReason: text("failure_reason", { enum: FAILURE_REASON_CODES }),
    postponedTo: date("postponed_to"),

    createdAt: createdAt(),
    statusChangedAt: instant("status_changed_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("shipments_merchant_reference").on(t.merchantId, t.reference),
    index("shipments_reference_idx").on(t.reference),
    index("shipments_phone_idx").on(t.recipientPhone),
    index("shipments_phone2_idx")
      .on(t.recipientPhone2)
      .where(sql`${t.recipientPhone2} is not null`),
    index("shipments_merchant_idx").on(t.merchantId, t.id),
    index("shipments_status_idx").on(t.status, t.id),
    index("shipments_origin_idx").on(t.originBranchId, t.id),
    index("shipments_destination_idx").on(t.destinationBranchId, t.id),
    index("shipments_holder_idx").on(t.holderUserId).where(sql`${t.holderUserId} is not null`),
    index("shipments_station_idx").on(t.stationId).where(sql`${t.stationId} is not null`),
    // الشحنات المفتوحة وحدها، فتبقى أرقام الرئيسية سريعة مهما كبر الأرشيف
    index("shipments_open_idx")
      .on(t.currentBranchId, t.status, t.statusChangedAt)
      .where(
        sql`${t.status} in ('new', 'picked_up', 'at_warehouse', 'in_transit', 'out_for_delivery')`,
      ),
    // مسلّمات اليوم لكل فرع ومندوب
    index("shipments_delivered_idx")
      .on(t.currentBranchId, t.statusChangedAt)
      .where(sql`${t.status} = 'delivered'`),
    index("shipments_needs_area_idx").on(t.id).where(sql`${t.areaId} is null`),
    check("shipments_cod_positive", sql`${t.codAmount} >= 0 and ${t.declaredValue} >= 0`),
    check(
      "shipments_fee_with_area",
      sql`(${t.fee} is null) = (${t.areaId} is null)
        and (${t.fee} is null) = (${t.destinationShare} is null)
        and (${t.fee} is null or ${t.destinationShare} between 0 and ${t.fee})`,
    ),
  ],
);

/** تُضاف فقط، ومقسمة حسب الشهر لأنها أسرع جدول يكبر */
export const shipmentEvents = pgTable(
  "shipment_events",
  {
    id: bigint("id", { mode: "number" }).notNull().generatedAlwaysAsIdentity(),
    at: instant("at").notNull().defaultNow(),
    shipmentId: bigint("shipment_id", { mode: "number" })
      .notNull()
      .references(() => shipments.id),
    type: text("type", { enum: EVENT_TYPES }).notNull(),
    status: text("status", { enum: STATUSES }).notNull(),
    actorId: uuid("actor_id").references(() => users.id),
    actorName: text("actor_name"),
    branchId: integer("branch_id").references(() => branches.id),
    stationId: integer("station_id").references(() => stations.id),
    reason: text("reason", { enum: FAILURE_REASON_CODES }),
    note: text("note"),
    lat: doublePrecision("lat"),
    lng: doublePrecision("lng"),
    details: jsonb("details").$type<Record<string, unknown>>(),
  },
  (t) => [
    primaryKey({ columns: [t.id, t.at] }),
    index("shipment_events_shipment_idx").on(t.shipmentId, t.id),
  ],
);

/** أرقام العمليات المنفذة، فلا تتكرر عند إعادة الإرسال */
export const processedRequests = pgTable("processed_requests", {
  id: uuid("id").primaryKey(),
  actorId: uuid("actor_id")
    .notNull()
    .references(() => users.id),
  shipmentId: bigint("shipment_id", { mode: "number" }).references(() => shipments.id),
  at: instant("at").notNull().defaultNow(),
});

/** أرقام كل فرع في كل يوم، تتحدث مع كل حدث بدل جمعها عند فتح الصفحة */
export const branchDays = pgTable(
  "branch_days",
  {
    /** اليوم بتوقيت بغداد */
    day: date("day").notNull(),
    branchId: integer("branch_id")
      .notNull()
      .references(() => branches.id),
    created: integer("created").notNull().default(0),
    outForDelivery: integer("out_for_delivery").notNull().default(0),
    delivered: integer("delivered").notNull().default(0),
    failed: integer("failed").notNull().default(0),
    returned: integer("returned").notNull().default(0),
    collected: amount("collected").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.day, t.branchId] })],
);
