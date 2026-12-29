/** «خريطة العمل»: كل ما لم ينته في مراحله الآن، وأين يتكدس ما تأخر منه */
import {
  LATE_HOURS,
  type MapReport,
  type ReportPlace,
  WORK_STAGE_CODES,
  type WorkStage,
} from "@dahab/shared";
import { and, sql } from "drizzle-orm";
import type { Db } from "../../db/client.ts";
import { shipmentFacts } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { sumFields } from "../dashboard/figures.ts";
import { stageOf } from "../shipments/work-stages.ts";
import { factsInScope } from "./cohort.ts";
import { branchesOf, inPlace } from "./report-places.ts";

interface Pile extends Record<string, unknown> {
  stage: WorkStage;
  branchId: number;
  count: number;
  late: number;
}
const FIELDS = ["count", "late"] as const;
/** ما تأخر أولاً، ثم الأكثر */
const worstFirst = (a: Pick<Pile, "count" | "late">, b: Pick<Pile, "count" | "late">) =>
  b.late - a.late || b.count - a.count;

/** ما يُنظر إليه بلا تمرير. الباقي في «الفروع والمراحل» */
const WORST_BRANCHES = 6;

export const mapReport = (
  db: Db,
  actor: Actor,
  place: ReportPlace,
  size = WORST_BRANCHES,
): Promise<MapReport> =>
  db.asActor(actor, async (tx) => {
    const { status, statusChangedAt, currentBranchId } = shipmentFacts;
    const { rows } = await tx.execute<Pile>(
      sql`select ${stageOf(shipmentFacts)} as stage, ${currentBranchId} as "branchId",
          count(*)::int as count,
          (count(*) filter (where ${statusChangedAt}
            < now() - make_interval(hours => ${LATE_HOURS})))::int as late
        from ${shipmentFacts} where ${and(
          sql`${status} in ('new', 'picked_up', 'at_warehouse', 'in_transit', 'out_for_delivery')`,
          factsInScope(actor),
          inPlace(actor, currentBranchId, place),
        )} group by 1, 2`,
    );
    const piles = rows.toSorted(worstFirst);
    const places = await branchesOf(tx, actor, place);
    // فرع واحد لا يُقارن بغيره
    const compared = places.length > 1 ? places : [];
    return {
      stages: WORK_STAGE_CODES.map((stage) => {
        const here = piles.filter((pile) => pile.stage === stage);
        const [worst] = here;
        const branch = compared.find(({ id }) => id === worst?.branchId);
        return {
          ...{ stage, ...sumFields(here, FIELDS) },
          worst:
            worst?.late && branch ? { id: branch.id, name: branch.name, late: worst.late } : null,
        };
      }),
      branches: compared
        .map(({ id, name }) => {
          const here = piles.filter(({ branchId }) => branchId === id);
          return { id, name, ...sumFields(here, FIELDS), stage: here[0]?.stage ?? null };
        })
        .filter(({ count }) => count > 0)
        .sort(worstFirst)
        .slice(0, size),
      total: sumFields(piles, FIELDS),
    };
  });
