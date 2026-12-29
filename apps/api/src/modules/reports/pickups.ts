/** «الاستلام من التجار»: طلبات كل مندوب بيوم موعدها، وزياراته التي عاد منها بلا شحنات */
import {
  type PickupCounts,
  type PickupsReport,
  type PickupsReportQuery,
  REPORT_ROWS,
} from "@dahab/shared";
import { and, sql } from "drizzle-orm";
import type { Db } from "../../db/client.ts";
import { pickupMisses, pickups } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { sumFields } from "../dashboard/figures.ts";
import { onDays } from "../shipments/shipment-filters.ts";
import { peopleNamed } from "./people-names.ts";
import { inPlace } from "./report-places.ts";

export const pickupsReport = (
  db: Db,
  actor: Actor,
  { from, to, page, ...place }: PickupsReportQuery,
  size = REPORT_ROWS,
): Promise<PickupsReport> =>
  db.asActor(actor, async (tx) => {
    const { rows: asked } = await tx.execute<{ key: string | null } & Omit<PickupCounts, "missed">>(
      sql`select ${pickups.courierId}::text as key, count(*)::int as asked,
          (count(*) filter (where ${pickups.status} = 'done'))::int as done,
          (count(*) filter (where ${pickups.status} = 'done'
            and ${pickups.endedAt} <= ${pickups.dueAt}))::int as "onTime"
        from ${pickups} where ${and(
          sql`${pickups.day} between ${from} and ${to} and ${pickups.status} <> 'cancelled'`,
          inPlace(actor, pickups.branchId, place),
        )} group by ${pickups.courierId}`,
    );
    const { rows: missed } = await tx.execute<{ key: string; n: number }>(
      sql`select ${pickupMisses.courierId}::text as key, count(*)::int as n from ${pickupMisses}
        where ${and(...onDays(pickupMisses.at, from, to), inPlace(actor, pickupMisses.branchId, place))}
        group by ${pickupMisses.courierId}`,
    );
    const known = new Map(missed.map(({ key, n }) => [key as string | null, n]));
    const rows = asked.map((row) => ({ ...row, missed: known.get(row.key) ?? 0 }));
    // عاد من كل ما ذهب إليه، فأُسندت الطلبات كلها إلى غيره
    for (const { key, n } of missed) {
      if (asked.some((row) => row.key === key)) continue;
      rows.push({ key, asked: 0, done: 0, onTime: 0, missed: n });
    }
    rows.sort((a, b) => b.done - a.done || b.asked - a.asked);
    const shown = rows.slice((page - 1) * size, page * size);
    const names = await peopleNamed(
      tx,
      shown.flatMap(({ key }) => key ?? []),
    );
    return {
      items: shown.map((row) => ({
        ...row,
        name: row.key === null ? "لم تُسند إلى أحد" : (names.get(row.key)?.name ?? "غير معروف"),
        note: (row.key && names.get(row.key)?.branch) || null,
      })),
      total: sumFields(rows, ["asked", "done", "onTime", "missed"]),
      rows: rows.length,
    };
  });
