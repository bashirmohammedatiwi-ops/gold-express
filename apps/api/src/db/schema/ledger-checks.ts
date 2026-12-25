/** الفحص المالي كل ليلة: نتيجته، وأين وصل فحص كل حساب */
import type { LedgerCheckResult } from "@dahab/shared";
import { bigint, date, integer, jsonb, pgTable } from "drizzle-orm/pg-core";
import { amount, instant } from "./columns.ts";
import { accounts } from "./ledger.ts";

export const ledgerChecks = pgTable("ledger_checks", {
  /** ليلة واحدة، فحص واحد. إعادته تكتب فوقه */
  day: date("day").primaryKey(),
  startedAt: instant("started_at").notNull(),
  finishedAt: instant("finished_at").notNull(),
  failures: integer("failures").notNull(),
  results: jsonb("results").$type<LedgerCheckResult[]>().notNull(),
});

/** رصيد الحساب وآخر قيد فيه عند آخر فحص ناجح، فلا يُجمع الدفتر كله كل ليلة */
export const accountCheckpoints = pgTable("account_checkpoints", {
  accountId: integer("account_id")
    .primaryKey()
    .references(() => accounts.id),
  balance: amount("balance").notNull(),
  lastEntryId: bigint("last_entry_id", { mode: "number" }).notNull(),
});
