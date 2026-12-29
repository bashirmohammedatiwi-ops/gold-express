/** «الفروع والمراحل»: ما عند كل فرع الآن، وما سُلّم وما رجع فيه في أيام */
import type { BranchStages, ReportQuery, StagesReport } from "@dahab/shared";
import { and, inArray, sql } from "drizzle-orm";
import type { Db } from "../../db/client.ts";
import { shipments } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { IS_DELIVERED } from "../../lib/scope.ts";
import { NOTHING_OPEN, standingsOf, sumFields } from "../dashboard/figures.ts";
import { onDays } from "../shipments/shipment-filters.ts";
import { branchesOf } from "./report-places.ts";

const FIELDS = [
  ...["fresh", "pickedUp", "atWarehouse", "inTransit", "outForDelivery"],
  ...["late", "delivered", "returned"],
] as (keyof BranchStages)[];

export const stagesReport = (db: Db, actor: Actor, query: ReportQuery): Promise<StagesReport> =>
  db.asActor(actor, async (tx) => {
    const places = await branchesOf(tx, actor, query);
    const ids = places.map(({ id }) => id);
    const standings = await standingsOf(tx, ids);
    const ended = ids.length
      ? await tx
          .select({
            id: shipments.currentBranchId,
            delivered: sql<number>`(count(*) filter (where ${IS_DELIVERED}))::int`,
            returned: sql<number>`(count(*) filter (where ${shipments.status} = 'returned'))::int`,
          })
          .from(shipments)
          .where(
            and(
              inArray(shipments.currentBranchId, ids),
              sql`${shipments.status} in ('delivered', 'partially_delivered', 'returned')`,
              ...onDays(shipments.statusChangedAt, query.from, query.to),
            ),
          )
          .groupBy(shipments.currentBranchId)
      : [];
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
