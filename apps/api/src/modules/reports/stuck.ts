/** «المتأخرة والمعلقة»: ما لم ينته، ومنذ كم يوم لم يتحرك، وعند من هو الآن */
import {
  LATE_HOURS,
  REPORT_ROWS,
  STATUS_LABELS,
  type Status,
  type StuckBy,
  type StuckCounts,
  type StuckReport,
  type StuckReportQuery,
} from "@dahab/shared";
import { and, eq, type SQL, sql } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import type { Db } from "../../db/client.ts";
import { shipmentFacts } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { branchIdsOfRegion } from "../../lib/scope.ts";
import { sumFields } from "../dashboard/figures.ts";
import { factsInScope } from "./cohort.ts";
import { NAMES, namesFrom } from "./report-names.ts";

const facts = shipmentFacts;
const KEYS: Record<StuckBy, PgColumn> = {
  branch: facts.currentBranchId,
  stage: facts.status,
  courier: facts.holderUserId,
  merchant: facts.merchantId,
};
const NAMED = { branch: "atBranch", courier: "holder", merchant: "merchant" } as const;

const idle = (hours: number) =>
  sql`${facts.statusChangedAt} < now() - make_interval(hours => ${hours})`;
const COUNTS: Record<keyof StuckCounts, SQL> = {
  open: sql`true`,
  late: idle(LATE_HOURS),
  days3: sql`${facts.statusChangedAt} < now() - make_interval(days => 3)`,
  days7: sql`${facts.statusChangedAt} < now() - make_interval(days => 7)`,
  days14: sql`${facts.statusChangedAt} < now() - make_interval(days => 14)`,
  postponed: sql`${facts.postponedTo} < (now() at time zone 'Asia/Baghdad')::date`,
};
const FIELDS = Object.keys(COUNTS) as (keyof StuckCounts)[];

interface Group extends StuckCounts {
  key: string | null;
  sample: string;
}

export const stuckReport = (
  db: Db,
  actor: Actor,
  { by, page, regionId, branchId }: StuckReportQuery,
  size = REPORT_ROWS,
): Promise<StuckReport> =>
  db.asActor(actor, async (tx) => {
    const key = KEYS[by];
    const counts = FIELDS.map(
      (field) => sql`(count(*) filter (where ${COUNTS[field]}))::int as ${sql.identifier(field)}`,
    );
    const { rows } = await tx.execute<Group & Record<string, unknown>>(
      sql`select ${key}::text as key, max(${facts.id}) as sample, ${sql.join(counts, sql`, `)}
        from ${facts} where ${and(
          sql`${facts.status} in
            ('new', 'picked_up', 'at_warehouse', 'in_transit', 'out_for_delivery')`,
          factsInScope(actor),
          regionId ? sql`${facts.currentBranchId} in ${branchIdsOfRegion(regionId)}` : undefined,
          branchId ? eq(facts.currentBranchId, branchId) : undefined,
        )} group by ${key}`,
    );
    const stuck = rows
      .filter(({ late, postponed }) => late > 0 || postponed > 0)
      .sort((a, b) => b.late - a.late || b.days7 - a.days7);
    const shown = stuck.slice((page - 1) * size, page * size);
    const names =
      by === "stage"
        ? new Map<string, { name: string | null }>()
        : await namesFrom(
            tx,
            shown.map(({ sample }) => sample),
            NAMES[NAMED[by]],
          );
    const nameOf = (row: Group): string => {
      if (row.key === null) return "ليست مع أحد";
      if (by === "stage") return STATUS_LABELS[row.key as Status];
      return names.get(row.sample)?.name ?? row.key;
    };
    return {
      items: shown.map(({ sample, ...row }) => ({ ...row, name: nameOf({ sample, ...row }) })),
      total: sumFields(rows, FIELDS),
      rows: stuck.length,
    };
  });
