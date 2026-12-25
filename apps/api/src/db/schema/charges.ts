/** تحميل موظف مبلغاً، وكل ما حدث فيه */
import { CHARGE_EVENT_CODES, CHARGE_GROUND_CODES, CHARGE_STAGE_CODES } from "@dahab/shared";
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  pgTable,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { cases } from "./cases.ts";
import { amount, createdAt, instant } from "./columns.ts";
import { compensations } from "./compensations.ts";
import { branches } from "./organization.ts";
import { users } from "./users.ts";

export const charges = pgTable(
  "charges",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    caseId: integer("case_id")
      .notNull()
      .references(() => cases.id),
    /** null إذا كان عن نقص نقد */
    compensationId: integer("compensation_id").references(() => compensations.id),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    userName: text("user_name").notNull(),
    /** null في الإدارة العامة */
    branchId: integer("branch_id").references(() => branches.id),
    /** قضيتها خاصة، فلا يراها إلا صاحبها والإدارة العامة */
    isPrivate: boolean("is_private").notNull(),
    ground: text("ground", { enum: CHARGE_GROUND_CODES }).notNull(),
    reason: text("reason").notNull(),
    stage: text("stage", { enum: CHARGE_STAGE_CODES }).notNull().default("reply"),
    /** أكثر ما يمكن أن يُحمّله: النقص كله، أو ما دُفع للتاجر */
    value: amount("value").notNull(),
    amount: amount("amount"),
    monthlyWage: amount("monthly_wage"),
    instalment: amount("instalment"),
    relieved: amount("relieved").notNull().default(0),
    paid: amount("paid").notNull().default(0),
    /** نهاية مهلة المرحلة، أو موعد القسط القادم */
    dueAt: instant("due_at"),
    decideBy: instant("decide_by").notNull(),
    /** مدير: القرار عليه للإدارة وحدها، لا لمديره المباشر */
    isAboutManager: boolean("is_about_manager").notNull().default(false),
    openedAt: createdAt(),
    openedBy: uuid("opened_by")
      .notNull()
      .references(() => users.id),
    openedByName: text("opened_by_name").notNull(),
    decidedBy: uuid("decided_by").references(() => users.id),
    decidedByName: text("decided_by_name"),
    /** من نظر في اعتراضه */
    reviewedBy: uuid("reviewed_by").references(() => users.id),
    /** متى صار ديناً */
    owedAt: instant("owed_at"),
  },
  (t) => [
    // من أُعفي لا يُعاد تحميله عن القضية نفسها
    uniqueIndex("charges_case").on(t.caseId),
    index("charges_user_idx").on(t.userId, t.id),
    index("charges_stage_idx").on(t.stage, t.id),
    index("charges_branch_idx").on(t.branchId, t.id),
    index("charges_due_idx").on(t.dueAt).where(sql`${t.stage} in ('reply', 'objection')`),
    check(
      "charges_amount",
      sql`${t.amount} <= ${t.value} and ${t.relieved} between 0 and coalesce(${t.amount}, 0)
        and ${t.paid} between 0 and coalesce(${t.amount}, 0)`,
    ),
    check(
      "charges_owed",
      sql`(${t.stage} in ('instalments', 'refund', 'settled')) = (${t.owedAt} is not null)
        and (${t.owedAt} is null or (${t.amount} is not null and ${t.instalment} is not null))`,
    ),
  ],
);

/** تُضاف فقط */
export const chargeEvents = pgTable(
  "charge_events",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    chargeId: integer("charge_id")
      .notNull()
      .references(() => charges.id),
    at: createdAt(),
    kind: text("kind", { enum: CHARGE_EVENT_CODES }).notNull(),
    /** null للنظام نفسه */
    actorId: uuid("actor_id").references(() => users.id),
    actorName: text("actor_name"),
    amount: amount("amount"),
    /** الورقة التي وقّعها الموظف، أو رقم الحكم */
    paper: text("paper"),
    note: text("note"),
  },
  (t) => [index("charge_events_charge_idx").on(t.chargeId, t.id)],
);
