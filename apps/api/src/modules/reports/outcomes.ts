/** «الواصلة والراجعة»: ما صارت إليه شحنات أيام، حسب المحافظة أو التاجر أو المتجر أو المندوب أو الفرع */
import {
  arrivedShare,
  GOVERNORATES,
  OUTCOME_CODES,
  type Outcome,
  type OutcomeCounts,
  type OutcomesBy,
  type OutcomesReport,
  type OutcomesReportQuery,
  type OutcomesRow,
  REPORT_ROWS,
} from "@dahab/shared";
import { and, inArray, type SQL, sql } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import type { Db, Tx } from "../../db/client.ts";
import { shipmentFacts, shipments } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { sumFields } from "../dashboard/figures.ts";
import { outcomesOf } from "../shipments/outcomes.ts";
import { cohort, factsInScope, touching, withRoom } from "./cohort.ts";

const KEYS: Record<OutcomesBy, PgColumn> = {
  governorate: shipmentFacts.governorate,
  merchant: shipmentFacts.merchantId,
  store: shipmentFacts.storeId,
  courier: shipmentFacts.courierId,
  toBranch: shipmentFacts.destinationBranchId,
  fromBranch: shipmentFacts.originBranchId,
};
/** ما ليس له متجر أو مندوب أو منطقة يُعدّ أيضاً، وإلا نقص المجموع */
const NOBODY: Record<OutcomesBy, string> = {
  governorate: "",
  merchant: "",
  store: "تجار بلا متاجر",
  courier: "لم يخرج بها مندوب",
  toBranch: "لم تُحدد منطقتها",
  fromBranch: "",
};
const FIELDS: ("total" | Outcome)[] = ["total", ...OUTCOME_CODES];

/** أقل ما انتهى حتى تُقارن نسبته بغيره. شحنتان رجعتا لا تعنيان شيئاً */
const ENOUGH = 10;
const SORTS: Record<OutcomesReportQuery["sort"], (row: OutcomeCounts) => number> = {
  total: (row) => row.total,
  returned: (row) => row.returned,
  failed: (row) => row.failed,
  share: (row) =>
    row.delivered + row.partial + row.returned < ENOUGH ? -2 : -(arrivedShare(row) ?? 1),
};

interface Group extends OutcomeCounts {
  key: string | null;
  /** آخر شحنة فيها. منها يُقرأ الاسم كما كُتب فيها، فلا نفتح ملفاً خارج نطاق السائل */
  sample: string;
}

export const outcomesReport = (
  db: Db,
  actor: Actor,
  query: OutcomesReportQuery,
  size = REPORT_ROWS,
): Promise<OutcomesReport> =>
  db.asActor(actor, async (tx) => {
    await withRoom(tx);
    const { id, status, direction, attemptFailedAt } = shipmentFacts;
    const key = KEYS[query.by];
    const is = outcomesOf(shipmentFacts);
    const counts = OUTCOME_CODES.map(
      (code) => sql`(count(*) filter (where ${is[code]}))::int as ${sql.identifier(code)}`,
    );
    const source = await cohort(tx, {
      ...query,
      columns: [...new Set([id, status, direction, attemptFailedAt, key])],
      where: and(factsInScope(actor), touching(query)),
    });
    const { rows } = await tx.execute<Group & Record<string, unknown>>(
      sql`select ${key}::text as key, max(${id}) as sample, count(*)::int as total,
        ${sql.join(counts, sql`, `)} from ${source} group by ${key}`,
    );
    const rank = SORTS[query.sort];
    rows.sort((a, b) => rank(b) - rank(a) || b.total - a.total);
    const shown = rows.slice((query.page - 1) * size, query.page * size);
    const names = await namesOf(tx, query.by, shown);
    return {
      items: shown.map((row): OutcomesRow => {
        const { name, note } = names(row);
        return { key: row.key, name, note, ...pick(row) };
      }),
      total: sumFields(rows, FIELDS),
      rows: rows.length,
    };
  });

const pick = (row: OutcomeCounts): OutcomeCounts =>
  Object.fromEntries(FIELDS.map((field) => [field, row[field]])) as OutcomeCounts;

type Named = (row: Group) => { name: string; note: string | null };
async function namesOf(tx: Tx, by: OutcomesBy, groups: Group[]): Promise<Named> {
  if (by === "governorate") {
    return ({ key }) => ({ name: GOVERNORATES[key as keyof typeof GOVERNORATES], note: null });
  }
  const samples = groups.map(({ sample }) => Number(sample));
  const branch = (column: PgColumn): SQL<string | null> =>
    sql`(select d.name from branch_directory d where d.id = ${column})`;
  const nameIs: Record<Exclude<OutcomesBy, "governorate">, SQL<string | null>> = {
    merchant: sql`${shipments.merchantName}`,
    store: sql`${shipments.storeName}`,
    courier: sql`${shipments.courierName}`,
    toBranch: branch(shipments.destinationBranchId),
    fromBranch: branch(shipments.originBranchId),
  };
  const found = samples.length
    ? await tx
        .select({ id: shipments.id, name: nameIs[by], merchant: shipments.merchantName })
        .from(shipments)
        .where(inArray(shipments.id, samples))
    : [];
  const byId = new Map(found.map((row) => [row.id, row]));
  return ({ key, sample }) => {
    if (key === null) return { name: NOBODY[by], note: null };
    const row = byId.get(Number(sample));
    return { name: row?.name ?? key, note: by === "store" ? (row?.merchant ?? null) : null };
  };
}
