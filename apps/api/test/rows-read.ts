/** كم صفاً قرأته القاعدة من جدول. الزمن في قاعدة الاختبار الصغيرة لا يكشف من يقرأ الشركة كلها */
import { sql } from "drizzle-orm";
import type { Tx } from "../src/db/client.ts";

const readSoFar = async (tx: Tx, table: string): Promise<number> => {
  const { rows } = await tx.execute<{ n: string }>(
    sql`select seq_tup_read + coalesce(idx_tup_fetch, 0) as n
        from pg_stat_xact_user_tables where relname = ${table}`,
  );
  return Number(rows[0]?.n ?? 0);
};

export async function rowsRead(
  tx: Tx,
  table: string,
  run: () => Promise<unknown>,
): Promise<number> {
  // الجدول الصغير يُقرأ كله ولو كان له فهرس، فيُمنع ذلك ليظهر هل للاستعلام فهرس يصلح له
  await tx.execute(sql`set local enable_seqscan = off`);
  const before = await readSoFar(tx, table);
  await run();
  return (await readSoFar(tx, table)) - before;
}
