/** أرقام اليوم لكل فرع، تتحدث مع كل حدث */
import { sql } from "drizzle-orm";
import type { Tx } from "../../db/client.ts";

export async function bumpDay(
  tx: Tx,
  at: Date,
  branchId: number,
  n: {
    created?: number;
    out?: number;
    delivered?: number;
    failed?: number;
    returned?: number;
    collected?: number;
  },
): Promise<void> {
  await tx.execute(sql`select bump_branch_day(${at.toISOString()}::timestamptz, ${branchId}::int,
    ${n.created ?? 0}::int, ${n.out ?? 0}::int, ${n.delivered ?? 0}::int,
    ${n.failed ?? 0}::int, ${n.returned ?? 0}::int, ${n.collected ?? 0}::bigint)`);
}
