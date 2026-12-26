/**
 * نقل فرع من النظام القديم: ملفاته وعدّه ومسحه وأرقام الإدارة. تبقى هنا مسودة حتى توافق
 * الإدارة، ثم تدخل الدفتر والشحنات دفعة واحدة. والملفات تُحذف بعد مدتها لأن فيها هواتف زبائن.
 */
import {
  BRANCH_STAGES,
  OPENING_CALL_RESULTS,
  OPENING_FILE_KINDS,
  OPENING_SCAN_RESULTS,
  OPENING_STATUSES,
  type OpeningFields,
  type OpeningGapReasons,
} from "@dahab/shared";
import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  bigint,
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { amount, createdAt, instant } from "./columns.ts";
import { merchants } from "./merchants.ts";
import { branches } from "./organization.ts";
import { shipments } from "./shipments.ts";
import { users } from "./users.ts";

export const openings = pgTable(
  "openings",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    branchId: integer("branch_id")
      .notNull()
      .references(() => branches.id),
    status: text("status", { enum: OPENING_STATUSES }).notNull().default("draft"),
    createdAt: createdAt(),
    /** يختار به النظام عينة التجار الذين تتصل بهم الإدارة. لا يخرج من القاعدة */
    sampleSeed: uuid("sample_seed").notNull().defaultRandom(),
    startedBy: uuid("started_by")
      .notNull()
      .references(() => users.id),
    /** أي تغيير في ملف أو عدّ بعد التوقيع يمسحه */
    signedBy: uuid("signed_by").references(() => users.id),
    signedByName: text("signed_by_name"),
    signedAt: instant("signed_at"),
    /** من سجلات الإدارة، ومن أدخلها لا يرى أرقام الفرع قبلها */
    officeMerchants: amount("office_merchants"),
    officeHeld: amount("office_held"),
    /** لا سجل مستقلاً عند الإدارة، فتتصل بكل من رصيده كبير */
    hasOwnRecords: boolean("has_own_records").notNull().default(true),
    figuresBy: uuid("figures_by").references(() => users.id),
    figuresByName: text("figures_by_name"),
    gapReasons: jsonb("gap_reasons").$type<OpeningGapReasons>().notNull().default({}),
    /** قرار الإدارة أن يكمل النقل مع أن الغائب كثير */
    missingDecision: text("missing_decision"),
    missingDecidedBy: uuid("missing_decided_by").references(() => users.id),
    approvedBy: uuid("approved_by").references(() => users.id),
    approvedByName: text("approved_by_name"),
    approvedAt: instant("approved_at"),
    /** ما كتبته الدفعة في «أرصدة افتتاحية» للفرع. يعيد الفحص الليلي مقارنته */
    balance: amount("balance"),
    /** حال الفرع قبلها، ليعود إليها إذا أُلغيت */
    stageBefore: text("stage_before", { enum: BRANCH_STAGES }),
    cancelledBy: uuid("cancelled_by").references(() => users.id),
    cancelledAt: instant("cancelled_at"),
    cancelReason: text("cancel_reason"),
    filesDeletedAt: instant("files_deleted_at"),
  },
  (t) => [
    uniqueIndex("openings_one_live").on(t.branchId).where(sql`${t.status} <> 'cancelled'`),
    check(
      "openings_steps",
      sql`(${t.status} <> 'signed' or ${t.signedAt} is not null)
        and (${t.status} not in ('draft', 'signed') or ${t.approvedAt} is null)
        and (${t.approvedAt} is null) = (${t.balance} is null)
        and (${t.approvedAt} is null) = (${t.stageBefore} is null)
        and (${t.status} = 'cancelled') = (${t.cancelledAt} is not null)`,
    ),
  ],
);

const openingId = () =>
  integer("opening_id")
    .notNull()
    .references((): AnyPgColumn => openings.id, { onDelete: "cascade" });

export const openingFiles = pgTable(
  "opening_files",
  {
    openingId: openingId(),
    kind: text("kind", { enum: OPENING_FILE_KINDS }).notNull(),
    name: text("name").notNull(),
    uploadedBy: uuid("uploaded_by")
      .notNull()
      .references(() => users.id),
    uploadedByName: text("uploaded_by_name").notNull(),
    uploadedAt: instant("uploaded_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.openingId, t.kind] })],
);

export const openingRows = pgTable(
  "opening_rows",
  {
    openingId: integer("opening_id").notNull(),
    kind: text("kind", { enum: OPENING_FILE_KINDS }).notNull(),
    /** رقم السطر في ملفه */
    line: integer("line").notNull(),
    cells: jsonb("cells").$type<string[]>().notNull(),
    fields: jsonb("fields").$type<OpeningFields[(typeof OPENING_FILE_KINDS)[number]]>(),
    problem: text("problem"),
    /** رقم الشحنة في النظام القديم. فريد في كل الدفعات، إلا الشحنة وما دُفع عنها قبل تسليمها */
    oldNumber: text("old_number"),
    /** رقمها عندنا. يُحجز قبل النقل ليُطبع ملصقها ليلته */
    number: text("number"),
    /** رابط تتبعها على ملصق ليلة النقل، ويبقى لها بعد الموافقة */
    trackingToken: text("tracking_token"),
    /** أجرتها بسعر التاجر الجديد، لتراها الإدارة بجانب أجرة الملف */
    price: amount("price"),
  },
  (t) => [
    primaryKey({ columns: [t.openingId, t.kind, t.line] }),
    foreignKey({
      name: "opening_rows_file",
      columns: [t.openingId, t.kind],
      foreignColumns: [openingFiles.openingId, openingFiles.kind],
    }).onDelete("cascade"),
    index("opening_rows_old_number").on(t.oldNumber).where(sql`${t.oldNumber} is not null`),
  ],
);

/** نقد معدود في صندوق، أو مندوب لم يُقفل يومه الأخير */
export const openingCounts = pgTable(
  "opening_counts",
  {
    openingId: openingId(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    userName: text("user_name").notNull(),
    isCourier: boolean("is_courier").notNull(),
    /** عدّه صاحبه. صفر لمندوب غائب */
    counted: amount("counted"),
    witnessId: uuid("witness_id").references(() => users.id),
    witnessName: text("witness_name"),
    witnessedAt: instant("witnessed_at"),
    /** ما في الدفتر القديم، من سجل الإدارة */
    booked: amount("booked"),
    commission: amount("commission").notNull().default(0),
    bookedBy: uuid("booked_by").references(() => users.id),
  },
  (t) => [
    primaryKey({ columns: [t.openingId, t.userId] }),
    check(
      "opening_counts_positive",
      sql`${t.counted} >= 0 and ${t.booked} >= 0 and ${t.commission} >= 0`,
    ),
    check("opening_counts_witness", sql`${t.witnessId} is null or ${t.witnessId} <> ${t.userId}`),
  ],
);

/** سلفة موظف أو أقساط ضرر عليه من النظام القديم، بورقة وقّعها */
export const openingDebts = pgTable(
  "opening_debts",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    openingId: openingId(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    userName: text("user_name").notNull(),
    amount: amount("amount").notNull(),
    instalment: amount("instalment").notNull(),
    reason: text("reason").notNull(),
    paper: text("paper").notNull(),
    addedBy: uuid("added_by")
      .notNull()
      .references(() => users.id),
  },
  (t) => [
    index("opening_debts_opening_idx").on(t.openingId),
    check(
      "opening_debts_amount",
      sql`${t.amount} > 0 and ${t.instalment} between 1 and ${t.amount}`,
    ),
  ],
);

/** اتصال الإدارة بتاجر لتتأكد من رصيده، بهاتف من سجلاتها هي */
export const openingCalls = pgTable(
  "opening_calls",
  {
    openingId: openingId(),
    merchantId: integer("merchant_id")
      .notNull()
      .references(() => merchants.id),
    result: text("result", { enum: OPENING_CALL_RESULTS }).notNull(),
    /** ما سُئل عنه. إذا تغير بعد ملف جديد يُتصل به من جديد */
    amount: amount("amount").notNull(),
    note: text("note"),
    calledBy: uuid("called_by")
      .notNull()
      .references(() => users.id),
    calledByName: text("called_by_name").notNull(),
    calledAt: instant("called_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.openingId, t.merchantId] })],
);

/** كل قطعة مُسحت ليلة النقل. القطعة الواحدة سطر واحد ولو مُسحت مرتين */
export const openingScans = pgTable(
  "opening_scans",
  {
    openingId: openingId(),
    code: text("code").notNull(),
    result: text("result", { enum: OPENING_SCAN_RESULTS }).notNull(),
    branchId: integer("branch_id")
      .notNull()
      .references(() => branches.id),
    /** بقيت معه بعد أن مُسحت أمام شاهد */
    courierId: uuid("courier_id").references(() => users.id),
    courierName: text("courier_name"),
    scannedBy: uuid("scanned_by")
      .notNull()
      .references(() => users.id),
    scannedByName: text("scanned_by_name").notNull(),
    scannedAt: instant("scanned_at").notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.openingId, t.code] }),
    index("opening_scans_branch_idx").on(t.branchId, t.scannedAt),
  ],
);

/** ما نعرفه عن شحنة جاءت من النظام القديم، ولا تحتاجه شحنة غيرها */
export const movedShipments = pgTable(
  "moved_shipments",
  {
    shipmentId: bigint("shipment_id", { mode: "number" })
      .primaryKey()
      .references(() => shipments.id),
    openingId: integer("opening_id").references(() => openings.id),
    /** حُسبت أجرة رجوعها في القديم، فلا تُحسب مرة ثانية */
    returnFeeCharged: boolean("return_fee_charged").notNull().default(false),
    /** قد يكون ثمنها دُفع للتاجر من قبل، فيتوقف مالها عند تسليمها حتى تقرر الإدارة */
    maybePaid: text("maybe_paid"),
  },
  (t) => [index("moved_shipments_opening_idx").on(t.openingId)],
);
