/** نتائج الفحص المالي كل ليلة، للإدارة العامة وحدها */
import {
  LEDGER_CHECKS,
  type LedgerCheck,
  type LedgerCheckResult,
  ledgerCheckListSchema,
} from "@dahab/shared";
import { desc } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "../../db/client.ts";
import { ledgerChecks } from "../../db/schema/index.ts";
import { type Column, sheet } from "../../exports/document.ts";
import { actorOf, allow } from "../../http/guards.ts";
import type { Module } from "../../http/module.ts";
import type { Actor } from "../../lib/actor.ts";

const NIGHTS = 30;

/** من نطاقه أصغر من الشركة لا يرى شيئاً: سياسة القاعدة تحجبه */
const list = (db: Db, actor: Actor): Promise<LedgerCheck[]> =>
  db.asActor(actor, async (tx) => {
    const rows = await tx.select().from(ledgerChecks).orderBy(desc(ledgerChecks.day)).limit(NIGHTS);
    return rows.map(({ day, finishedAt, failures, results }) => ({
      day,
      finishedAt: finishedAt.toISOString(),
      failures,
      results,
    }));
  });

const COLUMNS: Column<LedgerCheckResult & { day: string }>[] = [
  { label: "الليلة", value: (r) => r.day },
  { label: "البند", width: 40, value: (r) => LEDGER_CHECKS[r.code] },
  { label: "الخلل", kind: "number", value: (r) => r.failures, total: true },
  {
    label: "أول ما ظهر",
    width: 50,
    value: (r) =>
      r.first
        .map(({ label, expected, actual }) => `${label}: ${actual} بدل ${expected}`)
        .join("، ") || null,
  },
];

export const ledgerChecksModule: Module = {
  name: "ledger-checks",
  register(app, { db, exporter }) {
    app.get(
      "/api/ledger-checks",
      {
        onRequest: allow("money.read"),
        schema: { response: { 200: ledgerCheckListSchema } },
      },
      async (request) => list(db, actorOf(request)),
    );
    exporter.route(app, {
      name: "ledger-checks",
      permissions: ["money.read"],
      query: z.object({}),
      filters: () => [],
      read: async (actor) => {
        const nights = await list(db, actor);
        const rows = nights.flatMap(({ day, results }) => results.map((r) => ({ day, ...r })));
        return {
          title: "الفحص المالي كل ليلة",
          sheets: [sheet("البنود", COLUMNS, rows)],
          complete: true,
        };
      },
    });
  },
};
