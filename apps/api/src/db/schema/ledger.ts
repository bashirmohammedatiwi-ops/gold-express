/** الدفتر: الحسابات وأرصدتها، والقيود وأسطرها، وما يستحقه كل تاجر سطراً سطراً */
import {
  ACCOUNT_KINDS,
  DUE_KINDS,
  DUE_STATES,
  ENTRY_KIND_CODES,
  GOVERNORATE_CODES,
  MONEY_PLACE_CODES,
  OPENING_WAITS,
} from "@dahab/shared";
import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  pgTable,
  pgView,
  primaryKey,
  smallint,
  text,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { carrierSettlements } from "./carriers.ts";
import { cashClosings } from "./cash.ts";
import { amount, instant, isScannable } from "./columns.ts";
import { merchants } from "./merchants.ts";
import { branches } from "./organization.ts";
import { payouts } from "./payouts.ts";
import { shipments } from "./shipments.ts";
import { users } from "./users.ts";

/** الرصيد مجموع أسطر الحساب، وتحدّثه post_entry وحدها. المدين موجب والدائن سالب */
export const accounts = pgTable(
  "accounts",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    kind: text("kind", { enum: ACCOUNT_KINDS }).notNull(),
    branchId: integer("branch_id").references(() => branches.id),
    userId: uuid("user_id").references(() => users.id),
    merchantId: integer("merchant_id").references(() => merchants.id),
    /** لكل عملة رصيدها. اليوم الدينار وحده */
    currency: text("currency", { enum: ["IQD"] })
      .notNull()
      .default("IQD"),
    balance: amount("balance").notNull().default(0),
    /** صاحب الحساب في نص واحد ولو كان بعضه فارغاً. عمود لا دالة في الفهرس: سياسة العزل لا تستعمل فهرس دالة */
    ownerKey: text("owner_key")
      .notNull()
      .generatedAlwaysAs(sql`account_key(kind, branch_id, user_id, merchant_id)`),
  },
  (t) => [
    uniqueIndex("accounts_owner_key").on(t.ownerKey, t.currency),
    index("accounts_user_idx").on(t.userId).where(sql`${t.userId} is not null`),
    index("accounts_merchant_idx").on(t.merchantId).where(sql`${t.merchantId} is not null`),
    index("accounts_branch_idx").on(t.branchId, t.kind),
    // لا يخرج من صندوق ما ليس فيه
    check(
      "accounts_box_not_negative",
      sql`${t.kind} not in ('cash_box', 'old_cash') or ${t.balance} >= 0`,
    ),
  ],
);

/** تُضاف فقط، ومقسمة حسب الشهر. التصحيح قيد جديد */
export const ledgerEntries = pgTable(
  "ledger_entries",
  {
    id: bigint("id", { mode: "number" }).notNull().generatedAlwaysAsIdentity(),
    at: instant("at").notNull().defaultNow(),
    kind: text("kind", { enum: ENTRY_KIND_CODES }).notNull(),
    /** الفرع الذي حدثت فيه. null للإدارة العامة */
    branchId: integer("branch_id").references(() => branches.id),
    shipmentId: bigint("shipment_id", { mode: "number" }).references(() => shipments.id),
    /** رقم الإقفال أو الدفعة أو التوريد الذي كتبه */
    documentId: integer("document_id"),
    actorId: uuid("actor_id").references(() => users.id),
    actorName: text("actor_name"),
    note: text("note"),
  },
  (t) => [
    primaryKey({ columns: [t.id, t.at] }),
    index("ledger_entries_branch_idx").on(t.branchId, t.id),
    index("ledger_entries_shipment_idx").on(t.shipmentId).where(sql`${t.shipmentId} is not null`),
    // تسوية الفرع مع الإدارة: ما ورّده وما وصله، بلا المرور على بقية قيوده
    index("ledger_entries_transfer_idx")
      .on(t.branchId, t.at)
      .where(sql`${t.kind} in ('transfer_sent', 'transfer_received')`),
  ],
);

export const ledgerLines = pgTable(
  "ledger_lines",
  {
    entryId: bigint("entry_id", { mode: "number" }).notNull(),
    at: instant("at").notNull(),
    position: smallint("position").notNull(),
    accountId: integer("account_id")
      .notNull()
      .references(() => accounts.id),
    amount: amount("amount").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.entryId, t.at, t.position] }),
    index("ledger_lines_account_idx").on(t.accountId, t.entryId),
    check("ledger_lines_not_zero", sql`${t.amount} <> 0`),
  ],
);

/**
 * ما تحرك في كل حساب كل يوم بتوقيت بغداد. تكتبه القاعدة مع أسطر الدفتر نفسها (`sum_ledger_lines`).
 * به يُعرف رصيد أي يوم مضى بلا جمع ملايين الأسطر: الرصيد الآن ناقص ما تحرك بعده.
 * ترتيبه باليوم، فالأيام القريبة متجاورة وتُقرأ معاً.
 */
export const ledgerDays = pgTable(
  "ledger_days",
  {
    accountId: integer("account_id")
      .notNull()
      .references(() => accounts.id),
    day: date("day").notNull(),
    amount: amount("amount").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.day, t.accountId] }),
    index("ledger_days_account_idx").on(t.accountId, t.day),
  ],
);

/** ومجموع كل شهر منها، فلا يطول حساب يوم مضى عليه سنة. month أول يوم في الشهر */
export const ledgerMonths = pgTable(
  "ledger_months",
  {
    month: date("month").notNull(),
    accountId: integer("account_id")
      .notNull()
      .references(() => accounts.id),
    amount: amount("amount").notNull(),
  },
  (t) => [primaryKey({ columns: [t.month, t.accountId] })],
);

/**
 * ربح كل يوم في كل فرع ومحافظة، من حسابات الإيراد والكلفة وحدها. تكتبه القاعدة مع أسطر الدفتر.
 * سطر لكل حساب، فمن يكتب فيه أقفل الحساب قبله ولا ينتظر قيدان أحدهما الآخر.
 */
export const profitDays = pgTable(
  "profit_days",
  {
    day: date("day").notNull(),
    accountId: integer("account_id")
      .notNull()
      .references(() => accounts.id),
    /** نوع الحساب وفرعه كما في accounts، حتى تُجمع الأشهر بلا ربط */
    kind: text("kind", { enum: ACCOUNT_KINDS }).notNull(),
    branchId: integer("branch_id").references(() => branches.id),
    /** محافظة الشحنة. فارغ لما ليس عن شحنة، كالإيجار */
    governorate: text("governorate", { enum: GOVERNORATE_CODES }),
    /** ما زاد به الربح. السالب كلفة، أو إيراد أُلغي */
    amount: amount("amount").notNull(),
  },
  (t) => [
    unique("profit_days_place").on(t.day, t.accountId, t.governorate).nullsNotDistinct(),
    index("profit_days_branch_idx").on(t.branchId, t.day),
  ],
);

/**
 * أثر كل قيد في الربح: سطر واحد ومعه التاجر والشحنة، فيُفتح ربح الفرع إلى تجاره وشحناتهم.
 * تكتبه القاعدة مع أسطر الدفتر، ومقسم بالشهر مثله. الكلفة تُحفظ موجبة، والفارغ لا شيء.
 */
export const profitLines = pgTable(
  "profit_lines",
  {
    entryId: bigint("entry_id", { mode: "number" }).notNull(),
    at: instant("at").notNull(),
    kind: text("kind", { enum: ENTRY_KIND_CODES }).notNull(),
    branchId: integer("branch_id").references(() => branches.id),
    merchantId: integer("merchant_id"),
    shipmentId: bigint("shipment_id", { mode: "number" }),
    governorate: text("governorate", { enum: GOVERNORATE_CODES }),
    fees: amount("fees"),
    couriers: amount("couriers"),
    carriers: amount("carriers"),
    /** نصيب الشركاء من أجورها */
    partners: amount("partners"),
    /** التعويضات بعد ما استُرد منها */
    compensations: amount("compensations"),
    /** فروقات وديون تحملتها الشركة */
    losses: amount("losses"),
    expenses: amount("expenses"),
  },
  (t) => [
    index("profit_lines_branch_idx").on(t.branchId, t.at, t.entryId),
    // ربحنا من تاجر واحد في ملفه، في كل فرع سلّم له
    index("profit_lines_merchant_idx")
      .on(t.merchantId, t.at)
      .where(sql`${t.merchantId} is not null`),
  ],
);

/**
 * حق التاجر عن كل شحنة، أو ما يُخصم منه. مجموع ما لم يُدفع منها هو رصيد حسابه في الدفتر.
 * بها يُعرف ما وصل نقده وما دخل دفعة، ولا تُدفع شحنة مرتين.
 */
export const merchantDues = pgTable(
  "merchant_dues",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    at: instant("at").notNull().defaultNow(),
    kind: text("kind", { enum: DUE_KINDS }).notNull(),
    merchantId: integer("merchant_id")
      .notNull()
      .references(() => merchants.id),
    /** فارغ لرصيد من النظام القديم وحده: شحنته انتهت قبلنا */
    shipmentId: bigint("shipment_id", { mode: "number" }).references(() => shipments.id),
    /** رقم شحنته في النظام القديم */
    oldNumber: text("old_number"),
    /** سبب السطر إذا لم يكن عن شحنة: رصيد سابق، سلفة، أجور راجع، تسوية شركة توصيل */
    reason: text("reason"),
    /** يخرج في كشف شريكه، أو الحساب الذي ضُم إليه، لا في كشفه. null يخرج للتاجر نفسه */
    payeeId: integer("payee_id").references(() => merchants.id),
    /** الفرع الذي سلّمها */
    branchId: integer("branch_id")
      .notNull()
      .references(() => branches.id),
    /** ما يزيد به مستحقه. السالب خصم */
    amount: amount("amount").notNull(),
    /** ما قُبض من الزبون، وأجرتنا منه، وعمولة المندوب أو أجرة شركة التوصيل كما سُجلت وقتها */
    cash: amount("cash").notNull().default(0),
    fee: amount("fee").notNull().default(0),
    commission: amount("commission").notNull().default(0),
    courierId: uuid("courier_id").references(() => users.id),
    /** قبضه مندوب تحته، ونقده على courierId. null قبضه هو */
    collectedBy: uuid("collected_by").references(() => users.id),
    /** سلّمتها شركة توصيل بدل المندوب، ونقدها يصل مع تسويتها */
    carrierId: integer("carrier_id").references(() => merchants.id),
    /** الإقفال الذي عُدّ فيه نقدها */
    closingId: integer("closing_id").references(() => cashClosings.id),
    /** متى دخل نقدها الصندوق. null ما دام بذمة المندوب أو الشركة */
    cashAt: instant("cash_at"),
    /**
     * خرج من دفعة راجعها الفرع، والتوريد لم يحمل نقدها: بقي في صندوقه حتى توريد يخرج بعد هذا الوقت.
     * تكتبه القاعدة
     */
    keptAt: instant("kept_at"),
    /**
     * سجل المندوب تسليمها من هاتفه قرب العنوان، ومعه رمز الزبون أو صورة.
     * وحدها تُدفع قبل وصول نقدها
     */
    isProven: boolean("is_proven").notNull().default(false),
    /** لا ينقص إثباتها إلا أن يصل ملف هذه الصورة من هاتفه */
    proofPhoto: uuid("proof_photo"),
    /** الدفعة التي حُجزت فيها. سطر واحد في دفعة واحدة، فلا تُدفع شحنة مرتين */
    payoutId: integer("payout_id").references(() => payouts.id),
    paidAt: instant("paid_at"),
    /** لشركة توصيل: التسوية التي دخل فيها، مع ما عليها */
    settlementId: integer("settlement_id").references(() => carrierSettlements.id),
    /** أوقفته قضية مفتوحة، فلا يدخل دفعة حتى تُحسم. رقم القضية */
    heldByCaseId: integer("held_by_case_id"),
    /** ما ينتظره رصيد قديم قبل أن يُدفع أو يُخصم */
    waitsFor: text("waits_for", { enum: OPENING_WAITS }),
    /** السلفة التي أخذت نصيبها منه، أو وجدته جاهزاً عند صرفها فتركته له. رقمها */
    advanceId: integer("advance_id"),
    /** أُلغي تسليمها قبل أن يصل نقدها أو تُدفع، فلا تدخل في أي مجموع */
    voidAt: instant("void_at"),
  },
  (t) => [
    index("merchant_dues_shipment_idx").on(t.shipmentId),
    check("merchant_dues_old_number_clean", isScannable(t.oldNumber)),
    uniqueIndex("merchant_dues_old_number")
      .on(t.oldNumber)
      .where(sql`${t.oldNumber} is not null and ${t.voidAt} is null`),
    check(
      "merchant_dues_source",
      sql`(${t.kind} in ('opening', 'carrier_settled'))
          = (num_nonnulls(${t.oldNumber}, ${t.reason}) = 1)
        and (${t.shipmentId} is not null or ${t.kind} in ('opening', 'carrier_settled'))`,
    ),
    index("merchant_dues_courier_cash_idx")
      .on(t.courierId)
      .where(sql`${t.cashAt} is null and ${t.voidAt} is null`),
    index("merchant_dues_closing_idx").on(t.closingId),
    index("merchant_dues_payout_idx").on(t.payoutId),
    index("merchant_dues_unpaid_idx")
      .on(t.merchantId, t.id)
      .where(sql`${t.paidAt} is null and ${t.voidAt} is null`),
    index("merchant_dues_waiting_idx")
      .on(t.merchantId, t.at, t.id)
      .where(sql`${t.cashAt} is null and ${t.voidAt} is null`),
    // ما كسبه الشريك شهراً شهراً، بين ملايين الأسطر
    index("merchant_dues_commission_idx")
      .on(t.merchantId, t.at)
      .where(sql`${t.kind} = 'partner_commission' and ${t.voidAt} is null`),
    index("merchant_dues_payee_idx").on(t.payeeId, t.id).where(sql`${t.payeeId} is not null`),
    // من عليه خصم لم يُستوفَ، وهم قليل
    index("merchant_dues_debts_idx")
      .on(t.merchantId)
      .where(sql`${t.amount} < 0 and ${t.paidAt} is null and ${t.voidAt} is null`),
    index("merchant_dues_held_idx").on(t.heldByCaseId).where(sql`${t.heldByCaseId} is not null`),
    index("merchant_dues_merchant_idx").on(t.merchantId, t.id),
    // تصحيح التسليم يقرأ تسليمات المندوب التي بعده
    index("merchant_dues_courier_idx").on(t.courierId, t.id),
    index("merchant_dues_collected_idx")
      .on(t.collectedBy, t.id)
      .where(sql`${t.collectedBy} is not null`),
    // أين مال ما لم ينته أمره: لم يُعدّ نقده أو لم يُدفع حقه. القليل من ملايين
    index("merchant_dues_open_idx")
      .on(t.shipmentId)
      .where(
        sql`${t.kind} = 'delivery' and ${t.voidAt} is null
          and (${t.paidAt} is null or ${t.cashAt} is null)`,
      ),
    // نقد كل فرع بوقت دخوله صندوقه: ما بعد آخر توريد فيه، وما بين توريدين في الطريق
    index("merchant_dues_boxed_idx")
      .on(t.branchId, sql`(coalesce(${t.keptAt}, ${t.cashAt}))`)
      .where(
        sql`${t.kind} = 'delivery' and ${t.voidAt} is null
          and ${t.paidAt} is null and ${t.cashAt} is not null`,
      ),
    // أجرة دفعها من رفض وما زالت مع المندوب
    index("merchant_dues_fee_waits_idx")
      .on(t.branchId)
      .where(sql`${t.kind} = 'return_paid' and ${t.cashAt} is null and ${t.voidAt} is null`),
    index("merchant_dues_waits_idx").on(t.id).where(sql`${t.waitsFor} is not null`),
    // «دُفع للتاجر» من الأحدث. قبله مئات الآلاف لم تُدفع بعد
    index("merchant_dues_paid_idx")
      .on(t.shipmentId)
      .where(sql`${t.kind} = 'delivery' and ${t.voidAt} is null and ${t.paidAt} is not null`),
    // تطبيقه يعدّ ما سلّمه اليوم مع كل فتح، ويعرض أيامه شهراً شهراً
    index("merchant_dues_courier_day_idx")
      .on(t.courierId, t.at)
      .where(sql`${t.kind} = 'delivery' and ${t.voidAt} is null`),
  ],
);

/** متى خرج آخر توريد من كل فرع */
export const branchRemits = pgView("branch_remits", {
  branchId: integer("branch_id").notNull(),
  lastAt: instant("last_at"),
}).existing();
/** توريد في الطريق، ومتى خرج الذي قبله */
export const remitsOnWay = pgView("remits_on_way", {
  branchId: integer("branch_id").notNull(),
  previousAt: instant("previous_at"),
  sentAt: instant("sent_at").notNull(),
}).existing();
/** دفعات لم تنته: مطلوبة أو راجعها الفرع أو وافقت الإدارة أو خرجت */
export const openPayouts = pgView("open_payouts", {
  id: integer("id").notNull(),
  branchId: integer("branch_id").notNull(),
  status: text("status").notNull(),
}).existing();

/**
 * أين مال كل شحنة سُلّمت الآن، وأين حق التاجر عنها. تعريفه في ملف الهجرة.
 * لا مبلغ فيه، فيُسأل عنه من يعدّ نقد المندوب أيضاً.
 */
export const deliveryMoney = pgView("delivery_money", {
  id: bigint("id", { mode: "number" }).notNull(),
  shipmentId: bigint("shipment_id", { mode: "number" }).notNull(),
  place: text("place", { enum: MONEY_PLACE_CODES }),
  due: text("due", { enum: DUE_STATES }).notNull(),
  closingId: integer("closing_id"),
  payoutId: integer("payout_id"),
  /** التوريد الذي حمل نقدها إلى الإدارة */
  remitId: integer("remit_id"),
  cashAt: instant("cash_at"),
  paidAt: instant("paid_at"),
}).existing();
