/** ما دخل في أيام التقرير، مجموعاً: ما انتهى من entry_days، وما بعده شحنة شحنة من مصدره */
import { and, between, eq, type SQL, sql } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import type { Db, Tx } from "../../db/client.ts";
import { entryDays, entryFacts, type REPORT_SUMS, reportSums } from "../../db/schema/index.ts";
import { onDays } from "../shipments/shipment-filters.ts";

/** كل ساعة: يجمع اليوم الذي انتهى، ومن تكرر من الزبائن. ما لم يُجمع بعد تقرؤه التقارير من أصله */
export const sumReports = (db: Db): Promise<void> =>
  db.asSystem(async (tx) => {
    await tx.execute(sql`select sum_reports()`);
  });

/**
 * ما قبله مجموع، وما بعده يُقرأ من أصله. يُسأل أولاً ثم يُكتب حداً للاثنين: ما جُمع بعد السؤال لا يُعدّ
 * مرتين. وداخل الاستعلام نفسه لا يصل الشرط إلى الفهرس، فتُقرأ الأيام كلها من أول يوم.
 */
export async function summedUntil(tx: Tx, name: (typeof REPORT_SUMS)[number]): Promise<SQL> {
  const [row] = await tx
    .select({ until: sql<string>`${reportSums.until}::text` })
    .from(reportSums)
    .where(eq(reportSums.name, name));
  return sql`${row?.until ?? "-infinity"}::timestamptz`;
}

type Columns = Record<"branchId" | "source" | "userId" | "merchantId", PgColumn>;
/** أعمدة ما يخرج من هنا. count يُجمع ولا يُعدّ */
export const ENTRIES = {
  day: sql`entries.day`,
  branchId: sql`entries.branch_id`,
  source: sql`entries.source`,
  userId: sql`entries.user_id`,
  merchantId: sql`entries.merchant_id`,
  count: sql`entries.count`,
  lastId: sql`entries.last_id`,
};

interface Entries {
  from: string;
  to: string;
  /** ما يُقسم عليه أو يُختار منه. المجموع لا يعرف من أدخل شحنات تاجر، فالاثنان معاً من الأصل */
  needs: { user: boolean; merchant: boolean };
  where: (columns: Columns) => SQL | undefined;
}
export async function entriesOf(tx: Tx, { from, to, needs, where }: Entries): Promise<SQL> {
  const columns = ({ branchId, source, userId, merchantId }: Columns) =>
    sql`${branchId} as branch_id, ${source} as source, ${userId} as user_id, ${merchantId} as merchant_id`;
  const until = needs.user && needs.merchant ? null : await summedUntil(tx, "entry_days");
  const fresh = sql`select (${entryFacts.at} at time zone 'Asia/Baghdad')::date as day,
      ${columns(entryFacts)}, 1 as count, ${entryFacts.shipmentId} as last_id
    from ${entryFacts} where ${and(
      ...onDays(entryFacts.at, from, to),
      until ? sql`${entryFacts.at} >= ${until}` : undefined,
      where(entryFacts),
    )}`;
  if (!until) return sql`(${fresh}) as entries`;
  const kind = needs.merchant ? "merchant" : "who";
  return sql`(select ${entryDays.day} as day, ${columns(entryDays)}, ${entryDays.count} as count,
      ${entryDays.lastId} as last_id
    from ${entryDays}
    where ${and(
      eq(entryDays.kind, kind),
      between(entryDays.day, from, to),
      sql`${entryDays.day} < (${until} at time zone 'Asia/Baghdad')::date`,
      where(entryDays),
    )}
    union all ${fresh}) as entries`;
}
