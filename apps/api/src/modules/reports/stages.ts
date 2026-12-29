/** «الفروع والمراحل»: ما عند كل فرع الآن، وما سُلّم وما رجع فيه في أيام */
import type { BranchStages, ReportQuery, StagesReport } from "@dahab/shared";
import { sql } from "drizzle-orm";
import type { Db } from "../../db/client.ts";
import { shipmentFacts } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { NOTHING_OPEN, standingsOf, sumFields } from "../dashboard/figures.ts";
import { outcomesOf } from "../shipments/outcomes.ts";
import { cohort, factsInScope } from "./cohort.ts";
import { branchesOf } from "./report-places.ts";

const FIELDS = [
  ...["fresh", "pickedUp", "atWarehouse", "inTransit", "outForDelivery"],
  ...["late", "delivered", "returned"],
] as (keyof BranchStages)[];

export const stagesReport = (db: Db, actor: Actor, query: ReportQuery): Promise<StagesReport> =>
  db.asActor(actor, async (tx) => {
    const places = await branchesOf(tx, actor, query);
    const ids = places.map(({ id }) => id);
    const { currentBranchId, status } = shipmentFacts;
    const is = outcomesOf(shipmentFacts);
    const standings = await standingsOf(tx, ids);
    const { rows: ended } = await tx.execute<{ id: number; delivered: number; returned: number }>(
      sql`select ${currentBranchId} as id,
          (count(*) filter (where ${is.delivered} or ${is.partial}))::int as delivered,
          (count(*) filter (where ${is.returned}))::int as returned
        from ${await cohort(tx, {
          ...{ basis: "ended", from: query.from, to: query.to },
          columns: [currentBranchId, status],
          where: factsInScope(actor),
        })} group by 1`,
    );
    const items = places
      .map(({ id, name, regionName, isActive }) => {
        const { needsArea: _, ...open } = standings.get(id) ?? NOTHING_OPEN;
        const { delivered = 0, returned = 0 } = ended.find((row) => row.id === id) ?? {};
        return { id, name, regionName, isActive, ...open, delivered, returned };
      })
      // فرع متوقف بلا شيء لا يُقارن بغيره
      .filter(({ isActive, ...row }) => isActive || FIELDS.some((field) => row[field] > 0))
      .map(({ isActive: _, ...row }) => row)
      .sort((a, b) => b.late - a.late || a.name.localeCompare(b.name, "ar"));
    return { items, total: sumFields(items, FIELDS) };
  });
