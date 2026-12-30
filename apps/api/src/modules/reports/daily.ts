import type { DailyReport, ReportQuery } from "@dahab/shared";
import { and, eq, sql, sum } from "drizzle-orm";
import type { Db } from "../../db/client.ts";
import { branchDays } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { sumFields } from "../dashboard/figures.ts";
import { inPlace } from "./report-places.ts";

type Metric = keyof DailyReport["total"];
const count = (key: Metric) => sql<number>`coalesce(${sum(branchDays[key])}, 0)`.mapWith(Number);
const metrics = {
  created: count("created"),
  outForDelivery: count("outForDelivery"),
  deliveredOfOut: count("deliveredOfOut"),
  delivered: count("delivered"),
  forced: count("forced"),
  failed: count("failed"),
  returned: count("returned"),
};

/** نفس عدادات الرئيسية. حصر الفروع داخل الربط حتى يظهر يوم بلا حركة أيضاً. */
export const dailyReport = (db: Db, actor: Actor, query: ReportQuery): Promise<DailyReport> =>
  db.asActor(actor, async (tx) => {
    const day = sql`${query.from}::date + series.n`;
    const items = await tx
      .select({ day: sql<string>`(${day})::text`, ...metrics })
      .from(sql`generate_series(0, ${query.to}::date - ${query.from}::date) as series(n)`)
      .leftJoin(
        branchDays,
        and(eq(branchDays.day, day), inPlace(actor, branchDays.branchId, query)),
      )
      .groupBy(sql`series.n`)
      .orderBy(sql`series.n desc`);
    return { items, total: sumFields(items, Object.keys(metrics) as Metric[]) };
  });
