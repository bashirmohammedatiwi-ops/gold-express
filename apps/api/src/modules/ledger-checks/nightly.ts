/** يشغّل الفحص المالي مرة كل ليلة، ويحفظ نتيجته للإدارة */
import {
  isoDayOf,
  LEDGER_CHECK_CODES,
  type LedgerCheckCode,
  type LedgerCheckResult,
} from "@dahab/shared";
import { desc, eq, type SQL, sql } from "drizzle-orm";
import { type Db, onlyRow, type Tx } from "../../db/client.ts";
import { ledgerChecks } from "../../db/schema/index.ts";
import { checksSince, moveCheckpoints } from "./checks.ts";

/** بعد إقفال آخر فرع، وقبل أن يفتح أول مخزن */
const FROM_HOUR = 3;
/** حركة سُجلت من هاتف بلا إنترنت تصل بتاريخها، فيُعاد النظر في أيام قبل آخر فحص */
const LOOK_BACK = 7 * 86_400_000;
const SHOWN = 5;

/** تستدعيها المهمة كل ساعة. لا تفعل شيئاً قبل موعدها أو إذا فُحصت هذه الليلة */
export async function checkLedgerNightly(db: Db, now = new Date()): Promise<void> {
  const today = isoDayOf(now);
  if (now < new Date(`${today}T0${FROM_HOUR}:00:00+03:00`)) return;
  await db.asSystem(async (tx) => {
    // كل سيرفر يحاول، والقفل يجعل واحداً فقط يفحص
    const { rows } = await tx.execute<{ mine: boolean }>(
      sql`select pg_try_advisory_xact_lock(hashtext('ledger_check')) as mine`,
    );
    if (!onlyRow(rows).mine) return;
    const [done] = await tx
      .select({ day: ledgerChecks.day })
      .from(ledgerChecks)
      .where(eq(ledgerChecks.day, today));
    if (!done) await checkLedger(tx, today);
  });
}

export async function checkLedger(tx: Tx, day: string): Promise<LedgerCheckResult[]> {
  const startedAt = new Date();
  const [last] = await tx
    .select({ startedAt: ledgerChecks.startedAt })
    .from(ledgerChecks)
    .orderBy(desc(ledgerChecks.day))
    .limit(1);
  const since = new Date(last ? last.startedAt.getTime() - LOOK_BACK : 0);
  const checks = checksSince(since);
  const results: LedgerCheckResult[] = [];
  for (const code of LEDGER_CHECK_CODES) results.push(await resultOf(tx, code, checks[code]));
  await tx.execute(moveCheckpoints(since));
  const values = {
    startedAt,
    finishedAt: new Date(),
    failures: results.reduce((sum, { failures }) => sum + failures, 0),
    results,
  };
  await tx
    .insert(ledgerChecks)
    .values({ day, ...values })
    .onConflictDoUpdate({ target: ledgerChecks.day, set: values });
  return results;
}

async function resultOf(tx: Tx, code: LedgerCheckCode, check: SQL): Promise<LedgerCheckResult> {
  const { rows } = await tx.execute<{
    label: string;
    expected: string;
    actual: string;
    total: number;
  }>(sql`select label, expected::text, actual::text, (count(*) over ())::int as total
    from (${check}) wrong limit ${SHOWN}`);
  return {
    code,
    failures: rows[0]?.total ?? 0,
    first: rows.map(({ label, expected, actual }) => ({
      label,
      expected: Number(expected),
      actual: Number(actual),
    })),
  };
}
