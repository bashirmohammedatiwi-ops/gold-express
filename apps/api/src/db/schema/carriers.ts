/** شركات التوصيل الشريكة: ما اتفقنا عليه، وما سلّمناها، وما قالته، والحساب بيننا */
import {
  CARRIER_BATCH_STATUSES,
  CARRIER_LINE_KIND_CODES,
  CARRIER_LINK_CODES,
  CARRIER_MEANING_CODES,
  CARRIER_PARCEL_STATUS_CODES,
  CARRIER_PAY_WAY_CODES,
  CARRIER_SYSTEM_CODES,
  CARRIER_UPDATE_STATUSES,
  FAILURE_REASON_CODES,
  GOVERNORATE_CODES,
  type StatementHeaders,
} from "@dahab/shared";
import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { amount, createdAt, instant, isScannable } from "./columns.ts";
import { merchants } from "./merchants.ts";
import { branches } from "./organization.ts";
import { payouts } from "./payouts.ts";
import { shipments } from "./shipments.ts";
import { users } from "./users.ts";

/** الشركة حساب تاجر: ما ترسله إلينا شحناته، وبأسعاره. وهنا ما يخص ما نرسله إليها */
export const carriers = pgTable("carriers", {
  merchantId: integer("merchant_id")
    .primaryKey()
    .references(() => merchants.id),
  link: text("link", { enum: CARRIER_LINK_CODES }).notNull(),
  /** لمن نتصل بنظامها وحدها */
  system: text("system", { enum: CARRIER_SYSTEM_CODES }),
  baseUrl: text("base_url"),
  /** مفتاحنا عندها، مشفراً. لا يظهر لأحد بعد حفظه */
  secret: text("secret"),
  /** null حتى يُتفق عليه، ولا تعمل قبله */
  debtCeiling: amount("debt_ceiling"),
  /** متى بدأت تستلم. null حتى يكتمل إعدادها */
  startedAt: instant("started_at"),
  /** أوقفناها عن الجديد. ما بعهدتها يكمل طريقه */
  stoppedAt: instant("stopped_at"),
  /** أين وصلنا في أخبارها */
  newsCursor: text("news_cursor"),
  heardAt: instant("heard_at"),
  /** لماذا تعذر آخر اتصال. null إذا نجح */
  linkError: text("link_error"),
  /** أسماء أعمدة كشفها كما اختارها موظف، فلا يُسأل عنها كل شهر */
  statementHeaders: jsonb("statement_headers").$type<StatementHeaders>(),
  createdBy: uuid("created_by")
    .notNull()
    .references(() => users.id),
  createdAt: createdAt(),
});
const carrierId = () =>
  integer("carrier_id")
    .notNull()
    .references(() => carriers.merchantId);

/** أين توصل، وبكم */
export const carrierPrices = pgTable(
  "carrier_prices",
  {
    carrierId: carrierId(),
    governorate: text("governorate", { enum: GOVERNORATE_CODES }).notNull(),
    centerFee: amount("center_fee").notNull(),
    edgeFee: amount("edge_fee").notNull(),
    returnFee: amount("return_fee").notNull(),
    /** تدخل شحنات هذه المحافظة قائمتها وحدها. بلاها لا تخرج إليها إلا باختيار الموظف */
    isRouted: boolean("is_routed").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.carrierId, t.governorate] }),
    check(
      "carrier_prices_not_negative",
      sql`least(${t.centerFee}, ${t.edgeFee}, ${t.returnFee}) >= 0`,
    ),
  ],
);

/** كل حالة وصلت منها، ومعناها عندنا. null حتى يحدده أحد */
export const carrierStatuses = pgTable(
  "carrier_statuses",
  {
    carrierId: carrierId(),
    code: text("code").notNull(),
    meaning: text("meaning", { enum: CARRIER_MEANING_CODES }),
    reason: text("reason", { enum: FAILURE_REASON_CODES }),
    firstSeenAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.carrierId, t.code] }),
    check(
      "carrier_statuses_reason",
      sql`(${t.meaning} is not distinct from 'failed') = (${t.reason} is not null)`,
    ),
  ],
);

/** قائمة تسليم واحدة: من المسح إلى تأكيد العدد */
export const carrierBatches = pgTable(
  "carrier_batches",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    carrierId: carrierId(),
    branchId: integer("branch_id")
      .notNull()
      .references(() => branches.id),
    status: text("status", { enum: CARRIER_BATCH_STATUSES }).notNull().default("open"),
    openedBy: uuid("opened_by")
      .notNull()
      .references(() => users.id),
    openedByName: text("opened_by_name").notNull(),
    openedAt: createdAt(),
    givenAt: instant("given_at"),
    /** مندوب الشركة الذي أخذها */
    receiverName: text("receiver_name"),
    endedAt: instant("ended_at"),
  },
  (t) => [
    uniqueIndex("carrier_batches_one_open")
      .on(t.carrierId, t.branchId)
      .where(sql`${t.status} = 'open'`),
    index("carrier_batches_branch_idx").on(t.branchId, t.id),
    index("carrier_batches_carrier_idx").on(t.carrierId, t.id),
  ],
);

/** شحنة عندها أو في طريقها إليها. الشحنة تُحول مرة واحدة في عمرها */
export const carrierParcels = pgTable(
  "carrier_parcels",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    batchId: integer("batch_id")
      .notNull()
      .references(() => carrierBatches.id),
    carrierId: carrierId(),
    shipmentId: bigint("shipment_id", { mode: "number" })
      .notNull()
      .references(() => shipments.id),
    branchId: integer("branch_id")
      .notNull()
      .references(() => branches.id),
    status: text("status", { enum: CARRIER_PARCEL_STATUS_CODES }).notNull().default("listed"),
    /** رقمها في نظام الشركة */
    number: text("number"),
    /** كما كان سعرها يوم دخلت القائمة */
    fee: amount("fee").notNull(),
    returnFee: amount("return_fee").notNull(),
    addedAt: createdAt(),
    /** الإرسال إلى نظامها. nextTryAt فارغ إذا لا شيء ينتظر */
    tries: integer("tries").notNull().default(0),
    nextTryAt: instant("next_try_at"),
    sendError: text("send_error"),
    confirmedAt: instant("confirmed_at"),
    confirmedByName: text("confirmed_by_name"),
    /** آخر ما قالته */
    lastCode: text("last_code"),
    heardAt: instant("heard_at"),
    /** سألنا نظامها بعد صمت يوم */
    askedAt: instant("asked_at"),
    /** قالت إنها أعادتها، ولم تصل مخزننا بعد */
    saidReturnedAt: instant("said_returned_at"),
    /** سلّمت قسماً منها ورفض التاجر مبلغه: كم قبضت. القضية تقرر من يدفع الفرق */
    refusedCash: amount("refused_cash"),
    endedAt: instant("ended_at"),
  },
  (t) => [
    uniqueIndex("carrier_parcels_once").on(t.shipmentId).where(sql`${t.status} <> 'removed'`),
    check("carrier_parcels_number_clean", isScannable(t.number)),
    index("carrier_parcels_number_idx").on(t.carrierId, t.number),
    index("carrier_parcels_batch_idx").on(t.batchId, t.id),
    /** كل ما مر بها، الأحدث أولاً: في بوابتها */
    index("carrier_parcels_carrier_idx").on(t.carrierId, t.id),
    index("carrier_parcels_open_idx")
      .on(t.carrierId, t.branchId, t.id)
      .where(sql`${t.status} in ('listed', 'given', 'held')`),
    /** ما في طريقه إليها ولم يصر بعهدتها، لحد دينها */
    index("carrier_parcels_waiting_idx")
      .on(t.carrierId, t.shipmentId)
      .where(sql`${t.status} in ('listed', 'given')`),
    index("carrier_parcels_sending_idx")
      .on(t.carrierId, t.nextTryAt)
      .where(sql`${t.nextTryAt} is not null`),
    index("carrier_parcels_silent_idx").on(t.heardAt).where(sql`${t.status} = 'held'`),
    index("carrier_parcels_ended_idx").on(t.carrierId, t.endedAt).where(sql`${t.status} = 'ended'`),
  ],
);

/** كل خبر وصل منها كما وصل. رقمه عندها يمنع تطبيقه مرتين */
export const carrierUpdates = pgTable(
  "carrier_updates",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    carrierId: carrierId(),
    externalId: text("external_id").notNull(),
    parcelId: integer("parcel_id")
      .notNull()
      .references(() => carrierParcels.id),
    branchId: integer("branch_id")
      .notNull()
      .references(() => branches.id),
    code: text("code").notNull(),
    saidAt: instant("said_at").notNull(),
    /** ما قبضته كما قالت. null إذا لم تقل */
    amount: amount("amount"),
    postponedTo: date("postponed_to"),
    note: text("note"),
    /** من سجّله من بوابة الشركة. null لما أرسله نظامها أو سجله موظفنا */
    byName: text("by_name"),
    status: text("status", { enum: CARRIER_UPDATE_STATUSES }).notNull(),
    /** لماذا لم يُطبّق */
    problem: text("problem"),
    createdAt: createdAt(),
    seenBy: uuid("seen_by").references(() => users.id),
    seenAt: instant("seen_at"),
  },
  (t) => [
    uniqueIndex("carrier_updates_once").on(t.carrierId, t.externalId),
    index("carrier_updates_parcel_idx").on(t.parcelId, t.id),
    index("carrier_updates_early_idx").on(t.parcelId).where(sql`${t.status} = 'early'`),
    index("carrier_updates_waiting_idx")
      .on(t.carrierId, t.code, t.id)
      .where(sql`${t.status} in ('unknown', 'refused') and ${t.seenAt} is null`),
  ],
);

/** تسوية بالصافي: ما عليها وما علينا في يوم واحد */
export const carrierSettlements = pgTable(
  "carrier_settlements",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    carrierId: carrierId(),
    at: createdAt(),
    theyOwe: amount("they_owe").notNull(),
    weOwe: amount("we_owe").notNull(),
    /** كيف وصل الصافي إلينا. null إذا كان لها، فيخرج في دفعة بموافقاتها */
    way: text("way", { enum: CARRIER_PAY_WAY_CODES }),
    reference: text("reference"),
    payoutId: integer("payout_id").references(() => payouts.id),
    byId: uuid("by_id")
      .notNull()
      .references(() => users.id),
    byName: text("by_name").notNull(),
    /** كم تسليماً سوّته، ومتوسط ما انتظرته ساعات. لأدائها بلا قراءة أسطرها */
    deliveries: integer("deliveries").notNull().default(0),
    waitedHours: integer("waited_hours").notNull().default(0),
  },
  (t) => [index("carrier_settlements_carrier_idx").on(t.carrierId, t.id)],
);

/** حسابها عندنا سطراً سطراً. مجموع ما لم يُسوَّ منه هو رصيدها في الدفتر */
export const carrierLines = pgTable(
  "carrier_lines",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    at: createdAt(),
    carrierId: carrierId(),
    shipmentId: bigint("shipment_id", { mode: "number" })
      .notNull()
      .references(() => shipments.id),
    branchId: integer("branch_id")
      .notNull()
      .references(() => branches.id),
    kind: text("kind", { enum: CARRIER_LINE_KIND_CODES }).notNull(),
    cash: amount("cash").notNull().default(0),
    fee: amount("fee").notNull().default(0),
    /** موجبه عليها، وسالبه لها */
    amount: amount("amount").notNull(),
    /** قالت إنها قبضت غير مبلغنا. يبقى بعد الحسم */
    saidCash: amount("said_cash"),
    /** خارج التسوية حتى يُحسم */
    isDisputed: boolean("is_disputed").notNull().default(false),
    decidedBy: uuid("decided_by").references(() => users.id),
    decidedByName: text("decided_by_name"),
    settlementId: integer("settlement_id").references(() => carrierSettlements.id),
    /** صُحّح تسليمها قبل أن يُسوّى */
    voidAt: instant("void_at"),
  },
  (t) => [
    index("carrier_lines_open_idx")
      .on(t.carrierId, t.id)
      .where(sql`${t.settlementId} is null and ${t.voidAt} is null`),
    index("carrier_lines_shipment_idx").on(t.shipmentId),
    index("carrier_lines_settlement_idx").on(t.settlementId),
  ],
);

/** ما انتهى عندها كل يوم في كل محافظة. تملؤه مهمة كل ساعة، فلا يُقرأ تاريخها كله مع كل فتح */
export const carrierDays = pgTable(
  "carrier_days",
  {
    carrierId: carrierId(),
    day: date("day").notNull(),
    governorate: text("governorate", { enum: GOVERNORATE_CODES }).notNull(),
    finished: integer("finished").notNull(),
    delivered: integer("delivered").notNull(),
    /** مجموع ما مضى من استلامها إلى تسليمها */
    deliverHours: integer("deliver_hours").notNull(),
  },
  (t) => [primaryKey({ columns: [t.carrierId, t.day, t.governorate] })],
);

/** مقارنة كل ليلة مع نظامها: ما اختلف وحده */
export const carrierChecks = pgTable(
  "carrier_checks",
  {
    carrierId: carrierId(),
    day: date("day").notNull(),
    matched: integer("matched").notNull(),
    finishedAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.carrierId, t.day] })],
);

/** ما اختلف في ذلك الفحص. كل فرع يرى ما يخص شحناته */
export const carrierDifferences = pgTable(
  "carrier_differences",
  {
    carrierId: carrierId(),
    day: date("day").notNull(),
    parcelId: integer("parcel_id")
      .notNull()
      .references(() => carrierParcels.id),
    branchId: integer("branch_id")
      .notNull()
      .references(() => branches.id),
    number: text("number").notNull(),
    theirNumber: text("their_number").notNull(),
    ours: text("ours").notNull(),
    theirs: text("theirs").notNull(),
  },
  (t) => [primaryKey({ columns: [t.carrierId, t.day, t.parcelId] })],
);
