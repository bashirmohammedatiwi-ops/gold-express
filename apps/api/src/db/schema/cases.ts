/** القضايا وما حدث في كل منها. المفقودة تُغلق وحدها إذا ظهرت، وغيرها يغلقه قرار */
import {
  CASE_EVENT_CODES,
  CASE_KINDS,
  CASE_OUTCOME_CODES,
  CASE_STAGE_CODES,
  WAITING_FOR_CODES,
} from "@dahab/shared";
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
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { boxChecks } from "./branch-cash.ts";
import { cashClosings } from "./cash.ts";
import { amount, createdAt, instant } from "./columns.ts";
import { merchants } from "./merchants.ts";
import { openings } from "./openings.ts";
import { branches } from "./organization.ts";
import { shipments } from "./shipments.ts";
import { cashTransfers } from "./transfers.ts";
import { users } from "./users.ts";

export const cases = pgTable(
  "cases",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    reportRequestId: uuid("report_request_id"),
    reportFingerprint: text("report_fingerprint"),
    kind: text("kind", { enum: CASE_KINDS }).notNull(),
    /** ما فُتحت بسببه: شحنة ضاعت أو أُلغي تسليمها، أو عدّ نقد في إقفال أو نقل أو جرد */
    shipmentId: bigint("shipment_id", { mode: "number" }).references(() => shipments.id),
    closingId: integer("closing_id").references(() => cashClosings.id),
    transferId: integer("transfer_id").references(() => cashTransfers.id),
    boxCheckId: integer("box_check_id").references(() => boxChecks.id),
    /** فرق أو ضياع ظهر ليلة نقل الفرع من النظام القديم */
    openingId: integer("opening_id").references((): AnyPgColumn => openings.id),
    merchantId: integer("merchant_id").references(() => merchants.id),
    /** الفرع الذي فُتحت فيه. null في الإدارة العامة */
    branchId: integer("branch_id").references(() => branches.id),
    /** الطرف الآخر في شحنة بين فرعين، ويرى القضية أيضاً */
    otherBranchId: integer("other_branch_id").references(() => branches.id),
    /** من تخصه: آخر من استلمها، أو من عليه النقص أو الشكوى. null إذا كانت على الفرع نفسه */
    heldById: uuid("held_by_id").references(() => users.id),
    heldByName: text("held_by_name"),
    value: amount("value").notNull(),
    /** ما وصل من نقدها بعد أن حُسمت */
    lateCash: amount("late_cash").notNull().default(0),
    note: text("note").notNull(),
    /** null إذا فتحها النظام */
    openedBy: uuid("opened_by").references(() => users.id),
    openedByName: text("opened_by_name"),
    stage: text("stage", { enum: CASE_STAGE_CODES }).notNull().default("open"),
    /** درجة التصعيد، كما في ESCALATION_LEVELS */
    level: smallint("level").notNull().default(0),
    /** null إذا لم يوجد في درجتها من يستلمها */
    ownerId: uuid("owner_id").references(() => users.id),
    ownerName: text("owner_name"),
    dueAt: instant("due_at").notNull().defaultNow(),
    waitingFor: text("waiting_for", { enum: WAITING_FOR_CODES }),
    /** يتوقف العداد من هنا، وليس بعد مدة الانتظار */
    waitingSince: instant("waiting_since"),
    /** لا يراها إلا الإدارة العامة والمدقق */
    isPrivate: boolean("is_private").notNull().default(false),
    openedAt: createdAt(),
    closedAt: instant("closed_at"),
    closedBy: uuid("closed_by").references(() => users.id),
    outcome: text("outcome", { enum: CASE_OUTCOME_CODES }),
    decisionNote: text("decision_note"),
    /** زيادة وافق المدير على إعادتها لصاحبها، وتنتظر من يصرفها من صندوقه */
    returnApprovedBy: uuid("return_approved_by").references(() => users.id),
  },
  (t) => [
    uniqueIndex("cases_report_request")
      .on(t.reportRequestId)
      .where(sql`${t.reportRequestId} is not null`),
    index("cases_branch_idx").on(t.branchId, t.id),
    index("cases_other_branch_idx")
      .on(t.otherBranchId, t.id)
      .where(sql`${t.otherBranchId} is not null`),
    index("cases_shipment_idx").on(t.shipmentId).where(sql`${t.shipmentId} is not null`),
    // القائمة والتصعيد يقرآن المفتوح وحده، بترتيب المهلة
    index("cases_due_idx").on(t.dueAt, t.id).where(sql`${t.closedAt} is null`),
    index("cases_owner_idx").on(t.ownerId).where(sql`${t.closedAt} is null`),
    index("cases_opened_idx").on(t.openedAt),
    index("cases_closed_idx").on(t.closedAt).where(sql`${t.closedAt} is not null`),
    uniqueIndex("cases_one_open").on(t.shipmentId, t.kind).where(sql`${t.closedAt} is null`),
    uniqueIndex("cases_one_absence")
      .on(t.heldById)
      .where(sql`${t.kind} = 'courier_absent' and ${t.closedAt} is null`),
    index("cases_closing_idx").on(t.closingId).where(sql`${t.closingId} is not null`),
    index("cases_transfer_idx").on(t.transferId).where(sql`${t.transferId} is not null`),
    index("cases_opening_idx").on(t.openingId).where(sql`${t.openingId} is not null`),
    index("cases_box_check_idx").on(t.boxCheckId).where(sql`${t.boxCheckId} is not null`),
    check(
      "cases_subject",
      sql`num_nonnulls(${t.closingId}, ${t.transferId}, ${t.boxCheckId},
          case when ${t.kind} in ('cash_shortage', 'cash_surplus') then ${t.openingId} end)
          = (case when ${t.kind} = 'cash_shortage'
            or (${t.kind} = 'cash_surplus' and ${t.shipmentId} is null) then 1 else 0 end)
        and (${t.kind} <> 'missing' or ${t.shipmentId} is not null)
        and (${t.kind} <> 'cash_shortage' or ${t.shipmentId} is null)`,
    ),
    check(
      "cases_closed",
      sql`(${t.closedAt} is null) = (${t.outcome} is null)
        and (${t.closedAt} is null) = (${t.stage} <> 'closed')`,
    ),
    check(
      "cases_waiting",
      sql`(${t.stage} = 'waiting') = (${t.waitingSince} is not null)
        and (${t.stage} = 'waiting') = (${t.waitingFor} is not null)`,
    ),
  ],
);

/** تُضاف فقط. ما كُتب في قضية لا يُعدّل ولا يُحذف */
export const caseEvents = pgTable(
  "case_events",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    caseId: integer("case_id")
      .notNull()
      .references(() => cases.id),
    at: createdAt(),
    kind: text("kind", { enum: CASE_EVENT_CODES }).notNull(),
    /** null للنظام نفسه */
    actorId: uuid("actor_id").references(() => users.id),
    actorName: text("actor_name"),
    note: text("note"),
  },
  (t) => [index("case_events_case_idx").on(t.caseId, t.id)],
);
