/** الشحنات وأحداثها */
import {
  DIRECTIONS,
  EVENT_TYPES,
  FAILURE_REASON_CODES,
  FEE_SOURCES,
  GOVERNORATE_CODES,
  HOLDER_TYPES,
  MOST_PARCELS,
  OPERATION_CODES,
  PARCEL_SIZES,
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
  smallint,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { agreements } from "./agreements.ts";
import { coverId } from "./branch-covers.ts";
import { amount, createdAt, instant, isScannable } from "./columns.ts";
import { merchantSalesChannels } from "./merchant-presets.ts";
import { merchantMembers } from "./merchant-team.ts";
import { areas, merchants, stores } from "./merchants.ts";
import { branches, stations } from "./organization.ts";
import { priceLists } from "./prices.ts";
import { reasons } from "./reasons.ts";
import { bags, trips } from "./trips.ts";
import { users } from "./users.ts";

const isOpen = (status: AnyPgColumn) =>
  sql`${status} in ('new', 'picked_up', 'at_warehouse', 'in_transit', 'out_for_delivery')`;

/**
 * ما تعدّه التقارير من كل شحنة، ومعه الفروع الأربعة التي يُعرف منها من يراها. مكتوب في فهارس الأيام
 * نفسها، فيُقرأ شهر الشركة كله منها ولا تُفتح مليون شحنة.
 */
const reported = <Column>(t: {
  id: Column;
  status: Column;
  direction: Column;
  attemptFailedAt: Column;
  governorate: Column;
  merchantId: Column;
  storeId: Column;
  courierId: Column;
  originBranchId: Column;
  destinationBranchId: Column;
  currentBranchId: Column;
  nextBranchId: Column;
}): Column[] => [
  ...[t.id, t.status, t.direction, t.attemptFailedAt, t.governorate],
  ...[t.merchantId, t.storeId, t.courierId],
  ...[t.originBranchId, t.destinationBranchId, t.currentBranchId, t.nextBranchId],
];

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
    storeId: integer("store_id"),
    storeName: text("store_name"),
    reference: text("reference"),
    /** الاسم محفوظ مع الطلب مثل اسم المتجر ليبقى في التقرير بعد تعطيل القناة. */
    channelId: integer("channel_id"),
    channelName: text("channel_name"),
    fragile: boolean("fragile").notNull().default(false),
    parcelSize: text("parcel_size", { enum: PARCEL_SIZES }),
    /** رقمها في النظام القديم إذا نُقلت منه. على ملصقها القديم، فيُمسح ويُبحث به */
    oldNumber: text("old_number"),

    recipientName: text("recipient_name"),
    recipientPhone: text("recipient_phone").notNull(),
    recipientPhone2: text("recipient_phone2"),
    governorate: text("governorate", { enum: GOVERNORATE_CODES }).notNull(),
    areaId: integer("area_id").references(() => areas.id),
    /** اسم المنطقة كما كتبه نظام التاجر ولم نعرفه. اختيار موظفنا لها يُحفظ للمرة القادمة */
    areaText: text("area_text"),
    address: text("address").notNull(),

    codAmount: amount("cod_amount").notNull(),
    declaredValue: amount("declared_value"),
    /** مبلغها قبل أول اتفاق أن يرجع منها شيء عند التسليم. فارغ إذا لا اتفاق */
    wholeAmount: amount("whole_amount"),
    pieces: integer("pieces").notNull(),
    description: text("description"),
    notes: text("notes"),
    allowOpen: boolean("allow_open").notNull(),

    /** تُثبَّت عند الإنشاء. فارغة فقط إذا لم تُحدد المنطقة بعد */
    fee: amount("fee"),
    feeSource: text("fee_source", { enum: FEE_SOURCES }),
    agreementId: integer("agreement_id").references(() => agreements.id),
    /** قائمة التاجر لحظة الإنشاء، ليُحسب بها السعر إذا تغيرت المنطقة بعدها */
    priceListId: integer("price_list_id").references(() => priceLists.id),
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

    /** شركة التوصيل التي هي عندها أو سلّمتها. يُمسح إذا رجعت الشحنة إلى مخزننا */
    carrierId: integer("carrier_id").references(() => merchants.id),
    carrierName: text("carrier_name"),
    /** رقمها في نظام الشركة، وهو على ملصقها. يبقى بعد رجوعها، فيُمسح ويُبحث به */
    carrierNumber: text("carrier_number"),

    /** الرحلة التي هي فيها الآن، والكيس الذي وُضعت فيه */
    tripId: integer("trip_id").references((): AnyPgColumn => trips.id),
    bagId: integer("bag_id").references((): AnyPgColumn => bags.id),
    /** المندوب الذي وُزعت عليه وهي في المخزن. يُمسح عند خروجها */
    plannedCourierId: uuid("planned_courier_id").references(() => users.id),

    /** زياراتها، والحالية منها. تبدأ الزيارة بدخول قائمة اليوم، و«لم يصل إليها» لا تُحسب */
    attempts: integer("attempts").notNull().default(0),
    /** متى خرجت من المخزن آخر مرة. منه تُحسب أيام بقائها مع المندوب، ولا يغيره النقل لغيره */
    wentOutAt: instant("went_out_at"),
    /** متى دخلت قائمة المندوب آخر مرة: عند خروجها، ثم كل صباح يوافق فيه عليها */
    listedAt: instant("listed_at"),
    notReachedAt: instant("not_reached_at"),
    /** كم يوماً متتالياً لم يصل إليها */
    notReachedDays: integer("not_reached_days").notNull().default(0),
    /** آخر إقفال ثُبّت فيه بقاؤها معه أمام شاهد */
    keptAt: instant("kept_at"),
    /** مسحها المندوب بهاتفه في إقفال يومه. لا تكفي حتى يؤكد الشاهد أنها أمامه */
    shownAt: instant("shown_at"),
    keepExtendedAt: instant("keep_extended_at"),
    /** تأكد راجعها وهي مع المندوب. يصير الاتجاه رجوعاً عندما تدخل المخزن */
    returnDecidedAt: instant("return_decided_at"),
    /** متى سُجلت للزيارة الحالية نتيجة غير التسليم */
    attemptFailedAt: instant("attempt_failed_at"),
    /** سُلّمت بقرار مدير الفرع لا بتأكيد المندوب */
    wasForced: boolean("was_forced").notNull().default(false),
    /** آخر مرة فشلت بسبب هذا العنوان. يبقى بعد التأجيل والخروج من جديد، حتى يُصحح العنوان */
    addressFailedAt: instant("address_failed_at"),
    failureReason: text("failure_reason", { enum: FAILURE_REASON_CODES }),
    /** السبب أو تفصيله من قائمة الإدارة، ونصه كما كان لحظة تسجيله. للتأجيل أيضاً */
    reasonId: integer("reason_id").references((): AnyPgColumn => reasons.id),
    reasonText: text("reason_text"),
    postponedTo: date("postponed_to"),
    /** مجموع أيام تأجيلها منذ إنشائها */
    postponedDays: integer("postponed_days").notNull().default(0),
    /** سُلّمت ويوم المندوب غير مفتوح. يُمسح عندما يوضح المشرف السبب، ويبقى في الخط الزمني */
    offHoursAt: instant("off_hours_at"),

    /** رجعت من هذه الشحنة عند تسليمها: قسم لم يأخذه الزبون، أو ما بدّله */
    splitFromId: bigint("split_from_id", { mode: "number" }).references(
      (): AnyPgColumn => shipments.id,
    ),

    /** رقم أول طرد في طلب من عدة طرود، وترتيبها فيه وعددها. فارغة لما أُرسل وحده */
    orderNumber: text("order_number").references((): AnyPgColumn => shipments.number),
    parcelNo: smallint("parcel_no"),
    parcelCount: smallint("parcel_count"),

    /** أبقاها التاجر عنده: لا تدخل عدد المندوب ولا يمسحها حتى يعيدها */
    heldBackAt: instant("held_back_at"),
    /** قال التاجر إن ملصقها خرج من الطابعة. تمسحه القاعدة إذا تغير شيء مكتوب عليه */
    labelPrintedAt: instant("label_printed_at"),

    /** موظف التاجر الذي أنشأها من تطبيقه. فارغ لما أنشأناه نحن */
    createdByMember: integer("created_by_member"),
    createdAt: createdAt(),
    statusChangedAt: instant("status_changed_at").notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      name: "shipments_store_of_merchant",
      columns: [t.storeId, t.merchantId],
      foreignColumns: [stores.id, stores.merchantId],
    }),
    foreignKey({
      name: "shipments_member_of_merchant",
      columns: [t.createdByMember, t.merchantId],
      foreignColumns: [merchantMembers.id, merchantMembers.merchantId],
    }),
    // متجران لتاجر واحد قد يبدأ ترقيم طلباتهما من الرقم نفسه. بلا رقم لا قيد. وطرود الطلب الواحد برقم واحد
    uniqueIndex("shipments_merchant_reference").on(
      t.merchantId,
      sql`coalesce(${t.storeId}, 0)`,
      t.reference,
      sql`coalesce(${t.parcelNo}, 1)`,
    ),
    uniqueIndex("shipments_order_parcel")
      .on(t.orderNumber, t.parcelNo)
      .where(sql`${t.orderNumber} is not null`),
    uniqueIndex("shipments_tracking_token").on(t.trackingToken),
    index("shipments_reference_idx").on(t.reference),
    // دفعة نقل أُلغيت تُرفع من جديد بأرقامها
    check("shipments_old_number_clean", isScannable(t.oldNumber)),
    check("shipments_parcel_size", sql`${t.parcelSize} in ('small','medium','large')`),
    check("shipments_channel_name", sql`(${t.channelId} is null) = (${t.channelName} is null)`),
    foreignKey({
      name: "shipments_sales_channel",
      columns: [t.channelId, t.merchantId],
      foreignColumns: [merchantSalesChannels.id, merchantSalesChannels.merchantId],
    }),
    uniqueIndex("shipments_old_number")
      .on(t.oldNumber)
      .where(sql`${t.oldNumber} is not null and ${t.status} <> 'cancelled'`),
    // البحث لا يعرف حالتها قبل أن يجدها، فلا يستعمل الذي قبله
    index("shipments_old_number_idx").on(t.oldNumber).where(sql`${t.oldNumber} is not null`),
    check("shipments_carrier_number_clean", isScannable(t.carrierNumber)),
    index("shipments_carrier_number_idx")
      .on(t.carrierNumber)
      .where(sql`${t.carrierNumber} is not null`),
    // وما قبلها لزبون التاجر نفسه: repeat_orders، وقائمة زبائنه
    index("shipments_phone_idx").on(t.recipientPhone, t.merchantId, t.createdAt, t.id),
    index("shipments_phone2_idx")
      .on(t.recipientPhone2)
      .where(sql`${t.recipientPhone2} is not null`),
    index("shipments_merchant_idx").on(t.merchantId, t.id),
    // موظف متجر واحد عند تاجر له متاجر كبيرة
    index("shipments_store_idx").on(t.storeId, t.id).where(sql`${t.storeId} is not null`),
    // ملف التاجر: آخر 30 يوماً وحدها، والمفتوح وحده
    index("shipments_merchant_created_idx").on(t.merchantId, t.createdAt),
    index("shipments_merchant_open_idx").on(t.merchantId, t.id).where(isOpen(t.status)),
    // أثر سعر جديد على شحنات مناطقه في آخر 30 يوماً. فيه كل ما تحتاجه fees_to_zone
    index("shipments_area_created_idx").on(
      t.areaId,
      t.createdAt,
      t.merchantId,
      t.storeId,
      t.originBranchId,
    ),
    // الجاهز للاستلام عند تاجر واحد
    index("shipments_ready_idx").on(t.merchantId, t.storeId).where(sql`${t.status} = 'new'`),
    // الأيام في القائمة تصير حدوداً للأرقام: shipment_ids_between. والهاتف للزبون الذي تكررت شحناته
    index("shipments_created_idx").on(
      ...[t.createdAt, ...reported(t)],
      ...[t.recipientPhone, t.splitFromId],
    ),
    index("shipments_out_idx")
      .on(t.wentOutAt, ...reported(t))
      .where(sql`${t.wentOutAt} is not null`),
    // شحنات من خرج بها آخر مرة، الأحدث أولاً
    index("shipments_courier_idx").on(t.courierId, t.id).where(sql`${t.courierId} is not null`),
    index("shipments_status_idx").on(t.status, t.id),
    index("shipments_origin_idx").on(t.originBranchId, t.id),
    index("shipments_destination_idx").on(t.destinationBranchId, t.id),
    index("shipments_current_idx").on(t.currentBranchId, t.id),
    index("shipments_next_idx").on(t.nextBranchId, t.id).where(sql`${t.nextBranchId} is not null`),
    // البحث باسم التاجر في فرع الوجهة
    index("shipments_destination_merchant_idx").on(t.destinationBranchId, t.merchantId, t.id),
    index("shipments_holder_idx").on(t.holderUserId).where(sql`${t.holderUserId} is not null`),
    /** مجموع ما عند كل شركة توصيل من الفهرس وحده */
    index("shipments_with_carrier_idx")
      .on(t.carrierId, t.codAmount)
      .where(sql`${t.holderType} = 'carrier'`),
    // ما طال بقاؤه مع المندوبين: القليل من كل ما خرج
    index("shipments_with_courier_idx")
      .on(t.wentOutAt)
      .where(sql`${t.status} = 'out_for_delivery' and ${t.holderType} = 'courier'`),
    index("shipments_trip_idx").on(t.tripId).where(sql`${t.tripId} is not null`),
    index("shipments_bag_idx").on(t.bagId).where(sql`${t.bagId} is not null`),
    index("shipments_planned_idx")
      .on(t.plannedCourierId)
      .where(sql`${t.plannedCourierId} is not null`),
    index("shipments_station_idx").on(t.stationId).where(sql`${t.stationId} is not null`),
    // الشحنات المفتوحة وحدها، فتبقى أرقام الرئيسية والتقارير سريعة مهما كبر الأرشيف
    index("shipments_open_idx")
      .on(
        ...[t.currentBranchId, t.status, t.statusChangedAt, t.createdAt],
        ...[t.direction, t.attemptFailedAt, t.postponedTo, t.governorate, t.merchantId],
        ...[t.holderType, t.holderUserId],
        ...[t.originBranchId, t.destinationBranchId, t.nextBranchId, t.id],
      )
      .where(isOpen(t.status)),
    // المتأخرة في الشركة كلها، الأحدث أولاً. بلا هذا تمر على كل ما انتهى حتى تجد القليل الذي تأخر
    index("shipments_open_latest_idx").on(t.id).where(isOpen(t.status)),
    // عمل المخزن يقرأ فرعاً واحداً، والشركة فيها مئات
    index("shipments_stored_idx").on(t.currentBranchId).where(sql`${t.status} = 'at_warehouse'`),
    index("shipments_off_hours_idx")
      .on(t.currentBranchId, t.offHoursAt)
      .where(sql`${t.offHoursAt} is not null`),
    // مسلّمات اليوم لكل فرع ومندوب
    index("shipments_delivered_idx")
      .on(t.currentBranchId, t.statusChangedAt)
      .where(sql`${t.status} in ('delivered', 'partially_delivered')`),
    // ما سُلّم أو تحرك في أيام يختارها من يبحث، في الشركة أو الإقليم
    index("shipments_moved_idx").on(t.statusChangedAt, ...reported(t), t.wentOutAt),
    // فلاتر تختار القليل من ملايين. بلا فهرسها تُقرأ كل الشحنات
    index("shipments_reason_idx")
      .on(t.failureReason, t.id)
      .where(sql`${t.failureReason} is not null`),
    index("shipments_reason_id_idx").on(t.reasonId, t.id).where(sql`${t.reasonId} is not null`),
    index("shipments_attempts_idx").on(t.attempts, t.id).where(sql`${t.attempts} > 1`),
    index("shipments_amount_idx").on(t.codAmount),
    index("shipments_split_idx").on(t.splitFromId).where(sql`${t.splitFromId} is not null`),
    /** «الراجعة» لفرع أو إقليم: عُشر الشحنات، فلا نمر على كلها */
    index("shipments_return_idx").on(t.id).where(sql`${t.direction} = 'return'`),
    /** ما لم يستلمه تجار الفرع بعد، أينما كان. المفتوح منها قليل، والأرشيف كله ليس فيه */
    index("shipments_returning_idx")
      .on(t.originBranchId, t.id)
      .where(sql`${t.direction} = 'return' and ${isOpen(t.status)}`),
    index("shipments_needs_area_idx").on(t.id).where(sql`${t.areaId} is null`),
    check(
      "shipments_parcel_of_order",
      sql`num_nonnulls(${t.orderNumber}, ${t.parcelNo}, ${t.parcelCount}) in (0, 3)
        and ${t.parcelNo} between 1 and ${t.parcelCount} and ${t.parcelCount} between 2 and ${sql.raw(String(MOST_PARCELS))}`,
    ),
    check("shipments_cod_positive", sql`${t.codAmount} >= 0 and ${t.declaredValue} >= 0`),
    check(
      "shipments_fee_with_area",
      sql`(${t.fee} is null) = (${t.areaId} is null)
        and (${t.fee} is null) = (${t.destinationShare} is null)
        and (${t.fee} is null) = (${t.feeSource} is null)
        and ${t.destinationShare} >= 0`,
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
    /** فعلها موظف التاجر من تطبيقه، بدل actorId */
    memberId: integer("member_id").references(() => merchantMembers.id),
    branchId: integer("branch_id").references(() => branches.id),
    stationId: integer("station_id").references(() => stations.id),
    reason: text("reason", { enum: FAILURE_REASON_CODES }),
    note: text("note"),
    lat: doublePrecision("lat"),
    lng: doublePrecision("lng"),
    details: jsonb("details").$type<Record<string, unknown>>(),
    coverId: coverId(),
  },
  (t) => [
    primaryKey({ columns: [t.id, t.at] }),
    index("shipment_events_shipment_idx").on(t.shipmentId, t.id),
    // كل ما دخل مخزن فرع، ولو خرج منه
    index("shipment_events_store_idx")
      .on(t.branchId, t.shipmentId)
      .where(sql`${t.type} in ('warehouse_in', 'arrive', 'back_to_warehouse')`),
    // ما لم ينجح تسليمه مع مندوب في أيام
    index("shipment_events_failed_idx")
      .on(t.actorId, t.at, t.shipmentId)
      .where(sql`${t.type} in ('fail_attempt', 'postpone')`),
  ],
);

/**
 * متى دخلت كل شحنة مخزننا أول مرة. تكتبه القاعدة من حدث الاستلام (ملف الهجرة).
 * جدول وحده لا عمود في الشحنات: يُملأ لملايينها في ثوانٍ، ولا يعيد كتابتها ولا فهارسها.
 */
export const storeEntries = pgTable(
  "store_entries",
  {
    shipmentId: bigint("shipment_id", { mode: "number" })
      .primaryKey()
      .references(() => shipments.id),
    at: instant("at").notNull(),
  },
  (t) => [index("store_entries_at_idx").on(t.at, t.shipmentId)],
);

/** أرقام العمليات المنفذة، فلا تتكرر عند إعادة الإرسال */
export const processedRequests = pgTable(
  "processed_requests",
  {
    id: uuid("id").primaryKey(),
    actorId: uuid("actor_id").references(() => users.id),
    memberId: integer("member_id").references(() => merchantMembers.id),
    /** إعادة الإرسال هي العملية نفسها. رقم مستعمل لعملية أخرى خطأ في التطبيق، ويُرفض */
    operation: text("operation", {
      enum: ["create", "call", "assign", ...OPERATION_CODES],
    }).notNull(),
    shipmentId: bigint("shipment_id", { mode: "number" }).references(() => shipments.id),
    at: instant("at").notNull().defaultNow(),
  },
  (t) => [check("processed_requests_one_side", sql`num_nonnulls(${t.actorId}, ${t.memberId}) = 1`)],
);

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
    /** المسلّم مما خرج في هذا اليوم، حتى لو سُلّم بعده */
    deliveredOfOut: integer("delivered_of_out").notNull().default(0),
    /** المسلّم إجبارياً، وهو داخل في المسلّم */
    forced: integer("forced").notNull().default(0),
    /** محاولات سُجلت لها نتيجة غير التسليم */
    failed: integer("failed").notNull().default(0),
    returned: integer("returned").notNull().default(0),
    collected: amount("collected").notNull().default(0),
    /** أجور تسليم المسلّم */
    fees: amount("fees").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.day, t.branchId] })],
);
