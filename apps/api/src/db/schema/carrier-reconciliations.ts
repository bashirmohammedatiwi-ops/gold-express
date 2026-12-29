/** مطابقة كشف شركة التوصيل بما عندنا في فترة، ومتابعة كل فرق. لا تكتب مالاً */
import {
  RECONCILE_COVERS_CODES,
  RECONCILE_OUTCOME_CODES,
  RECONCILE_SOURCE_CODES,
  RECONCILE_STEP_CODES,
  type ReconcileField,
  type ReconcileReason,
  SIDE_STATE_CODES,
} from "@dahab/shared";
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  pgTable,
  text,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { carrierParcels, carriers } from "./carriers.ts";
import { amount, createdAt, instant } from "./columns.ts";
import { users } from "./users.ts";

const carrierId = () =>
  integer("carrier_id")
    .notNull()
    .references(() => carriers.merchantId);

export const carrierReconciliations = pgTable(
  "carrier_reconciliations",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    requestId: uuid("request_id").notNull(),
    carrierId: carrierId(),
    fromDay: date("from_day").notNull(),
    toDay: date("to_day").notNull(),
    covers: text("covers", { enum: RECONCILE_COVERS_CODES }).notNull(),
    source: text("source", { enum: RECONCILE_SOURCE_CODES }).notNull(),
    fileName: text("file_name"),
    /** موظفنا. null إذا وصل من الشركة نفسها */
    byId: uuid("by_id").references(() => users.id),
    byName: text("by_name").notNull(),
    createdAt: createdAt(),
    comparedAt: instant("compared_at").notNull().defaultNow(),
    matched: integer("matched").notNull().default(0),
    different: integer("different").notNull().default(0),
    missingHere: integer("missing_here").notNull().default(0),
    missingThere: integer("missing_there").notNull().default(0),
    ourCash: amount("our_cash").notNull().default(0),
    ourFee: amount("our_fee").notNull().default(0),
    theirCash: amount("their_cash").notNull().default(0),
    theirFee: amount("their_fee").notNull().default(0),
  },
  (t) => [
    unique("carrier_reconciliations_request").on(t.carrierId, t.requestId),
    index("carrier_reconciliations_carrier_idx").on(t.carrierId, t.id),
    check("carrier_reconciliations_days", sql`${t.fromDay} <= ${t.toDay}`),
  ],
);

/** شحنة واحدة كما كتبتها الشركة وكما عندنا. ما قالته يبقى كما هو، وما عندنا يُقرأ مع كل مطابقة */
export const carrierReconciliationRows = pgTable(
  "carrier_reconciliation_rows",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    reconciliationId: integer("reconciliation_id")
      .notNull()
      .references(() => carrierReconciliations.id),
    carrierId: carrierId(),
    /** سطرها في كشفها. null لما عندنا وحدنا */
    line: integer("line"),
    parcelId: integer("parcel_id").references(() => carrierParcels.id),
    /** شحنة نعرفها، ولو لم نسلّمها لهذه الشركة */
    isOurs: boolean("is_ours").notNull(),
    number: text("number").notNull(),
    theirNumber: text("their_number"),
    saidState: text("said_state"),
    saidCash: amount("said_cash"),
    saidFee: amount("said_fee"),
    saidDay: date("said_day"),
    ourState: text("our_state", { enum: SIDE_STATE_CODES }),
    ourCash: amount("our_cash"),
    ourFee: amount("our_fee"),
    ourDay: date("our_day"),
    outcome: text("outcome", { enum: RECONCILE_OUTCOME_CODES }).notNull(),
    /** ما اختلف فيها، وسبب كل واحد بترتيبه. وما نقص عند أحدنا له سبب واحد */
    differs: text("differs").array().$type<ReconcileField[]>().notNull(),
    reasons: text("reasons").array().$type<ReconcileReason[]>().notNull(),
    step: text("step", { enum: RECONCILE_STEP_CODES }).notNull().default("open"),
    note: text("note"),
    noteByName: text("note_by_name"),
    noteAt: instant("note_at"),
    answer: text("answer"),
    answerByName: text("answer_by_name"),
    answerAt: instant("answer_at"),
  },
  (t) => [
    index("carrier_reconciliation_rows_idx").on(t.reconciliationId, t.outcome, t.id),
    index("carrier_reconciliation_rows_waiting_idx")
      .on(t.reconciliationId, t.id)
      .where(sql`${t.outcome} <> 'matched' and ${t.step} not in ('ours', 'theirs')`),
    /** ما عندنا وحدنا سطر واحد، ولو طُوبق مرات */
    uniqueIndex("carrier_reconciliation_rows_ours")
      .on(t.reconciliationId, t.parcelId)
      .where(sql`${t.line} is null`),
    index("carrier_reconciliation_rows_parcel_idx").on(t.parcelId),
  ],
);
