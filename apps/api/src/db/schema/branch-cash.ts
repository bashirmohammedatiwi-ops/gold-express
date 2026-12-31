/** نقد الفرع في يومه: جرد كل صندوق، والمصروفات، والحركات المؤشر عليها، وإقفال اليوم */
import { type DaySums, EXPENSE_CATEGORY_CODES, EXPENSE_STATUSES } from "@dahab/shared";
import { sql } from "drizzle-orm";
import {
  bigint,
  check,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { amount, createdAt, instant } from "./columns.ts";
import { branches } from "./organization.ts";
import { users } from "./users.ts";

export const boxChecks = pgTable(
  "box_checks",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    /** null صندوق في الإدارة العامة */
    branchId: integer("branch_id").references(() => branches.id),
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => users.id),
    ownerName: text("owner_name").notNull(),
    /** رصيده حسب القيود عند آخر عدّ، وآخر قيد دخل فيه */
    expected: amount("expected").notNull(),
    lastEntryId: bigint("last_entry_id", { mode: "number" }).notNull(),
    counted: amount("counted").notNull(),
    checkedAt: instant("checked_at").notNull().defaultNow(),
    closedAt: instant("closed_at"),
    note: text("note"),
    /** أُلغي بقيد معاكس. يبقى محفوظاً، ولا يُحسب جرداً بعدها */
    undoneAt: instant("undone_at"),
    undoneBy: uuid("undone_by").references(() => users.id),
    undoneByName: text("undone_by_name"),
    undoneNote: text("undone_note"),
  },
  (t) => [
    index("box_checks_branch_idx").on(t.branchId, t.id),
    index("box_checks_owner_idx").on(t.ownerId, t.id),
    // من يغطي فرعاً له فيه صندوق ثانٍ، ولكل صندوق جرده
    uniqueIndex("box_checks_one_open")
      .on(t.ownerId, sql`coalesce(${t.branchId}, 0)`)
      .where(sql`${t.closedAt} is null`),
    // لا يُلغى إلا جرد انتهى، وبسبب مكتوب
    check(
      "box_checks_undone",
      sql`${t.undoneAt} is null or (${t.closedAt} is not null and ${t.undoneNote} is not null)`,
    ),
  ],
);

export const branchClosings = pgTable(
  "branch_closings",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    branchId: integer("branch_id")
      .notNull()
      .references(() => branches.id),
    day: date("day").notNull(),
    closedAt: instant("closed_at").notNull().defaultNow(),
    closedBy: uuid("closed_by")
      .notNull()
      .references(() => users.id),
    closedByName: text("closed_by_name").notNull(),
    /** آخر قيد في هذا اليوم. ما بعده يخص اليوم التالي */
    lastEntryId: bigint("last_entry_id", { mode: "number" }).notNull(),
    sums: jsonb("sums").$type<DaySums>().notNull(),
    absent: integer("absent").notNull(),
    note: text("note"),
  },
  (t) => [unique("branch_closings_day").on(t.branchId, t.day)],
);

export const expenses = pgTable(
  "expenses",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    /** null مصروف الإدارة العامة */
    branchId: integer("branch_id").references(() => branches.id),
    category: text("category", {
      enum: EXPENSE_CATEGORY_CODES,
    }).notNull(),
    amount: amount("amount").notNull(),
    description: text("description").notNull(),
    receipt: text("receipt"),
    /** اليوم الذي يخصه المصروف، كما في وصله. قد يسبق يوم إدخاله ويوم دفعه */
    spentOn: date("spent_on").notNull().default(sql`(now() at time zone 'Asia/Baghdad')::date`),
    status: text("status", { enum: EXPENSE_STATUSES }).notNull().default("requested"),
    createdAt: createdAt(),
    preparedBy: uuid("prepared_by")
      .notNull()
      .references(() => users.id),
    preparedByName: text("prepared_by_name").notNull(),
    decidedBy: uuid("decided_by").references(() => users.id),
    decidedByName: text("decided_by_name"),
    decidedAt: instant("decided_at"),
    paidBy: uuid("paid_by").references(() => users.id),
    paidByName: text("paid_by_name"),
    paidAt: instant("paid_at"),
    note: text("note"),
  },
  (t) => [
    index("expenses_branch_idx").on(t.branchId, t.id),
    // المصروفات لأي فترة، بيومها أو يوم إدخالها أو يوم دفعها
    index("expenses_spent_idx").on(t.spentOn),
    index("expenses_created_idx").on(t.createdAt),
    index("expenses_paid_idx").on(t.paidAt).where(sql`${t.paidAt} is not null`),
    index("expenses_open_idx").on(t.branchId).where(sql`${t.status} in ('requested', 'approved')`),
    check("expenses_positive", sql`${t.amount} > 0`),
    // من أعدّه لا يوافق عليه، ومن وافق لا يصرفه من صندوقه
    check(
      "expenses_other_people",
      sql`${t.decidedBy} is null or ${t.status} in ('rejected', 'cancelled')
        or (${t.decidedBy} <> ${t.preparedBy} and ${t.decidedBy} is distinct from ${t.paidBy})`,
    ),
  ],
);

/** حركة أشّر عليها المدير. لا يُورَّد مالها حتى تُوضَّح ويُغلق التأشير */
export const boxFlags = pgTable(
  "box_flags",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    branchId: integer("branch_id")
      .notNull()
      .references(() => branches.id),
    entryId: bigint("entry_id", { mode: "number" }).notNull(),
    amount: amount("amount").notNull(),
    reason: text("reason").notNull(),
    flaggedBy: uuid("flagged_by")
      .notNull()
      .references(() => users.id),
    flaggedByName: text("flagged_by_name").notNull(),
    flaggedAt: createdAt(),
    explanation: text("explanation"),
    explainedBy: uuid("explained_by").references(() => users.id),
    explainedByName: text("explained_by_name"),
    clearedAt: instant("cleared_at"),
    clearedBy: uuid("cleared_by").references(() => users.id),
    clearedByName: text("cleared_by_name"),
  },
  (t) => [
    index("box_flags_branch_idx").on(t.branchId, t.id),
    uniqueIndex("box_flags_one_open").on(t.entryId).where(sql`${t.clearedAt} is null`),
    check("box_flags_other_people", sql`${t.clearedBy} <> ${t.explainedBy}`),
  ],
);
