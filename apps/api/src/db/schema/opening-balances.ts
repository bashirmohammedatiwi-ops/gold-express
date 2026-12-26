/** بعد نقل الفرع: جواب كل تاجر عن رصيده، واعتراضه، وكل ما كُتب في «أرصدة افتتاحية» بعد الدفعة */
import {
  OPENING_ANSWERS,
  OPENING_MOVE_CODES,
  OPENING_MOVE_STATUSES,
  type OpeningShipmentFields,
} from "@dahab/shared";
import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { cases } from "./cases.ts";
import { amount, createdAt, instant } from "./columns.ts";
import { merchantDues } from "./ledger.ts";
import { merchants } from "./merchants.ts";
import { openings } from "./openings.ts";
import { branches } from "./organization.ts";
import { photos } from "./photos.ts";
import { shipments } from "./shipments.ts";
import { users } from "./users.ts";

/** كشف كل تاجر يوم الفتح. رصيده متوقف حتى تتأكد منه الإدارة ويجيب هو */
/** أوراق وقّعها التجار في الفروع: كشف، أو تصحيح ينقص حقهم، أو شحنة لهم. تبقى صورها ما بقيت */
export const openingPapers = pgTable(
  "opening_papers",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    openingId: integer("opening_id")
      .notNull()
      .references(() => openings.id),
    branchId: integer("branch_id")
      .notNull()
      .references(() => branches.id),
    merchantId: integer("merchant_id")
      .notNull()
      .references(() => merchants.id),
    number: text("number").notNull(),
    photoId: integer("photo_id")
      .notNull()
      .unique()
      .references(() => photos.id),
    /** بصمة الصورة كما وصلت: صورة واحدة لا تثبت توقيعين */
    hash: text("hash").notNull().unique(),
    recordedBy: uuid("recorded_by")
      .notNull()
      .references(() => users.id),
    at: createdAt(),
  },
  (t) => [index("opening_papers_merchant_idx").on(t.merchantId)],
);

export const openingStatements = pgTable(
  "opening_statements",
  {
    openingId: integer("opening_id")
      .notNull()
      .references(() => openings.id),
    merchantId: integer("merchant_id")
      .notNull()
      .references(() => merchants.id),
    balance: amount("balance").notNull(),
    confirmedAt: instant("confirmed_at"),
    confirmedBy: uuid("confirmed_by").references(() => users.id),
    confirmedByName: text("confirmed_by_name"),
    confirmNote: text("confirm_note"),
    answer: text("answer", { enum: OPENING_ANSWERS }),
    answeredAt: instant("answered_at"),
    answeredByName: text("answered_by_name"),
    /** وقّعها في الفرع بدل جوابه من تطبيقه */
    paperId: integer("paper_id").references(() => openingPapers.id),
  },
  (t) => [
    primaryKey({ columns: [t.openingId, t.merchantId] }),
    index("opening_statements_merchant_idx").on(t.merchantId),
    check("opening_statements_answer", sql`(${t.answer} is null) = (${t.answeredAt} is null)`),
  ],
);

/** سطر يعترض عليه التاجر، أو سطر لم يجده في كشفه */
export const openingObjections = pgTable(
  "opening_objections",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    openingId: integer("opening_id")
      .notNull()
      .references(() => openings.id),
    merchantId: integer("merchant_id")
      .notNull()
      .references(() => merchants.id),
    caseId: integer("case_id")
      .notNull()
      .references(() => cases.id),
    dueId: bigint("due_id", { mode: "number" }).references(() => merchantDues.id),
    /** الرقم القديم، أو سبب السطر */
    label: text("label").notNull(),
    written: amount("written"),
    said: amount("said").notNull(),
    note: text("note").notNull(),
    accepted: amount("accepted"),
    /** قُبل والشك لصالحه، فيدخل في حد الشك */
    isUnproven: boolean("is_unproven").notNull().default(false),
    decidedAt: instant("decided_at"),
  },
  (t) => [
    index("opening_objections_merchant_idx").on(t.merchantId),
    index("opening_objections_case_idx").on(t.caseId),
    // اعتراض واحد على السطر. من رُفض اعتراضه يفتح تذكرة
    uniqueIndex("opening_objections_due").on(t.dueId).where(sql`${t.dueId} is not null`),
    uniqueIndex("opening_objections_label")
      .on(t.openingId, t.merchantId, t.label)
      .where(sql`${t.dueId} is null`),
    check("opening_objections_decided", sql`(${t.accepted} is null) = (${t.decidedAt} is null)`),
  ],
);

/** تفصيل ما لا يحمله العمود: شحنة تُضاف، أو صندوق في الإدارة */
export type OpeningMoveDetails =
  | { shipment: OpeningShipmentFields }
  | { account: "bank" | "cash_box"; userId: string | null; userName: string | null };

/** لا يتغير «أرصدة افتتاحية» بعد الدفعة إلا بسطر من هنا، ويقارنهما الفحص الليلي */
export const openingMoves = pgTable(
  "opening_moves",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    requestId: uuid("request_id").notNull().defaultRandom(),
    kind: text("kind", { enum: OPENING_MOVE_CODES }).notNull(),
    status: text("status", { enum: OPENING_MOVE_STATUSES }).notNull().default("waiting"),
    at: createdAt(),
    /** null لما يخص الإدارة العامة وحدها */
    openingId: integer("opening_id").references(() => openings.id),
    branchId: integer("branch_id").references(() => branches.id),
    /** فرع لم ينتقل، وصل منه النقد أو أُرسل إليه */
    fromBranchId: integer("from_branch_id").references(() => branches.id),
    merchantId: integer("merchant_id").references(() => merchants.id),
    caseId: integer("case_id").references(() => cases.id),
    /** ما يزيد به حق التاجر، أو نقد الإدارة */
    amount: amount("amount").notNull(),
    /** ما كُتب في «أرصدة افتتاحية». صفر حتى يُنفَّذ */
    change: amount("change").notNull().default(0),
    oldNumber: text("old_number"),
    reason: text("reason").notNull(),
    /** سند نقد الإدارة */
    paper: text("paper"),
    /** وقّعها التاجر بدل موافقته من تطبيقه */
    paperId: integer("paper_id").references(() => openingPapers.id),
    details: jsonb("details").$type<OpeningMoveDetails>(),
    preparedBy: uuid("prepared_by")
      .notNull()
      .references(() => users.id),
    preparedByName: text("prepared_by_name").notNull(),
    branchBy: uuid("branch_by").references(() => users.id),
    branchByName: text("branch_by_name"),
    officeBy: uuid("office_by").references(() => users.id),
    officeByName: text("office_by_name"),
    merchantAt: instant("merchant_at"),
    merchantByName: text("merchant_by_name"),
    needsMerchant: boolean("needs_merchant").notNull().default(false),
    doneAt: instant("done_at"),
    shipmentId: bigint("shipment_id", { mode: "number" }).references(() => shipments.id),
    refusedByName: text("refused_by_name"),
    refuseReason: text("refuse_reason"),
  },
  (t) => [
    unique("opening_moves_request").on(t.requestId),
    index("opening_moves_branch_idx").on(t.branchId, t.id),
    index("opening_moves_merchant_idx").on(t.merchantId),
    index("opening_moves_opening_idx").on(t.openingId),
    uniqueIndex("opening_moves_old_number")
      .on(t.oldNumber)
      .where(sql`${t.kind} = 'shipment' and ${t.status} = 'waiting'`),
    check(
      "opening_moves_steps",
      sql`(${t.status} = 'done') = (${t.doneAt} is not null)
        and (${t.status} = 'refused') = (${t.refuseReason} is not null)
        and (${t.change} = 0 or ${t.status} = 'done')
        and ${t.preparedBy} is distinct from ${t.branchBy}
        and (${t.kind} in ('objection', 'case') or ${t.preparedBy} is distinct from ${t.officeBy})`,
    ),
  ],
);
