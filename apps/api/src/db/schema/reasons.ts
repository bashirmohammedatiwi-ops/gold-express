/** أسباب عدم التسليم والتأجيل كما تكتبها الإدارة، وما ينتظر وقته من أعمال تلقائية بعدها */
import { FAILURE_REASON_CODES, REASON_ACTION_CODES, REASON_KIND_CODES } from "@dahab/shared";
import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  bigint,
  boolean,
  check,
  index,
  integer,
  pgTable,
  smallint,
  text,
  unique,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { createdAt, instant } from "./columns.ts";
import { shipments } from "./shipments.ts";

/** يُخفى ولا يُحذف: شحنات قديمة تشير إليه */
export const reasons = pgTable(
  "reasons",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    kind: text("kind", { enum: REASON_KIND_CODES }).notNull(),
    parentId: integer("parent_id").references((): AnyPgColumn => reasons.id),
    /** كيف يُعامل في المتابعة والقضايا والربط. لا يتغير بعد إضافته */
    code: text("code", { enum: FAILURE_REASON_CODES }),
    label: text("label").notNull(),
    isActive: boolean("is_active").notNull().default(true),
    /** سبب النظام لمعناه: ما يصل بالمعنى وحده يُسجَّل به */
    isBuiltIn: boolean("is_built_in").notNull().default(false),
    action: text("action", { enum: REASON_ACTION_CODES }).notNull().default("none"),
    waitHours: smallint("wait_hours").notNull().default(2),
    times: smallint("times").notNull().default(1),
  },
  (t) => [
    unique("reasons_label").on(t.kind, t.parentId, t.label).nullsNotDistinct(),
    uniqueIndex("reasons_built_in").on(t.code).where(sql`${t.isBuiltIn}`),
    check("reasons_meaning", sql`(${t.kind} = 'failure') = (${t.code} is not null)`),
  ],
);

export const STEP_OUTCOMES = [
  "done",
  /** تغيّر حالها قبل وقته */
  "dropped",
  /** لا يُقبل الآن، ففُتحت مهمة متابعة */
  "refused",
] as const;

export const automaticSteps = pgTable(
  "automatic_steps",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    shipmentId: bigint("shipment_id", { mode: "number" })
      .notNull()
      .references(() => shipments.id),
    /** السبب الرئيسي. null إذا كان لأن التاجر معفى من المتابعة */
    reasonId: integer("reason_id").references(() => reasons.id),
    action: text("action", { enum: REASON_ACTION_CODES }).notNull(),
    dueAt: instant("due_at").notNull(),
    createdAt: createdAt(),
    closedAt: instant("closed_at"),
    outcome: text("outcome", { enum: STEP_OUTCOMES }),
  },
  (t) => [
    uniqueIndex("automatic_steps_one_open").on(t.shipmentId).where(sql`${t.closedAt} is null`),
    index("automatic_steps_due_idx").on(t.dueAt).where(sql`${t.closedAt} is null`),
    index("automatic_steps_shipment_idx").on(t.shipmentId),
    check("automatic_steps_closed", sql`(${t.closedAt} is null) = (${t.outcome} is null)`),
  ],
);
