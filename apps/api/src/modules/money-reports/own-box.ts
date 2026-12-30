/**
 * صندوق الموظف يُجرد بلا أن يعرف صاحبه كم يجب أن يكون فيه. فما تحرك فيه بعد آخر جرد لا يظهر له
 * في كشفه، ولا في المركز المالي، ولا في «أين النقد».
 */
import { and, desc, eq, gt, isNotNull, isNull, or, sql } from "drizzle-orm";
import type { Tx } from "../../db/client.ts";
import { accounts, boxChecks, ledgerLines, users } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { worksInBranch } from "../../lib/covers.ts";
import { receivesCash } from "../../lib/hidden-cash.ts";
import { qualified } from "../../lib/scope.ts";

interface Box {
  id: number;
  ownerId: string;
  branchId: number | null;
}

/** آخر جرد ثبت، وآخر قيد كان في الصندوق حينها مع قيد الفرق نفسه. الجرد الملغى لا يُحسب */
export async function lastCheckOf(tx: Tx, box: Box) {
  const [check] = await tx
    .select({
      closedAt: sql<Date>`${boxChecks.closedAt}`.mapWith(boxChecks.closedAt),
      counted: boxChecks.counted,
      lastEntryId: sql<number>`greatest(${boxChecks.lastEntryId}, (
        select max(l.entry_id) from ledger_lines l
        join ledger_entries e on e.id = l.entry_id and e.at = l.at
        where l.account_id = ${box.id} and l.entry_id > ${qualified(boxChecks.lastEntryId)}
          and e.kind in ('shortage', 'surplus') and e.document_id = ${qualified(boxChecks.id)}
          and e.at between ${qualified(boxChecks.checkedAt)} and ${qualified(boxChecks.closedAt)}
      ))`.mapWith(Number),
    })
    .from(boxChecks)
    .where(
      and(
        eq(boxChecks.ownerId, box.ownerId),
        sql`${boxChecks.branchId} is not distinct from ${box.branchId}`,
        isNotNull(boxChecks.closedAt),
        isNull(boxChecks.undoneAt),
      ),
    )
    .orderBy(desc(boxChecks.id))
    .limit(1);
  return check;
}

interface Uncounted {
  branchId: number | null;
  /** أول ما تحرك فيه بعد آخر جرد */
  since: Date;
}

/** صناديقه التي فيها ما لم يجرده بعد. صندوق في فرع لم يعد يعمل فيه لا يجرده هو. تُقرأ بصلاحية النظام */
export async function uncountedBoxes(tx: Tx, actor: Actor): Promise<Uncounted[]> {
  if (!receivesCash(actor)) return [];
  const boxes = await tx
    .select({ id: accounts.id, branchId: accounts.branchId })
    .from(accounts)
    .innerJoin(users, eq(users.id, accounts.userId))
    .where(
      and(
        eq(accounts.kind, "cash_box"),
        eq(accounts.userId, actor.id),
        or(
          and(isNull(accounts.branchId), isNull(users.branchId)),
          worksInBranch(accounts.branchId, "cash.receive"),
        ),
      ),
    );
  const found: Uncounted[] = [];
  for (const { id, branchId } of boxes) {
    const check = await lastCheckOf(tx, { id, branchId, ownerId: actor.id });
    const [moved] = await tx
      .select({ since: sql<Date | null>`min(${ledgerLines.at})`.mapWith(ledgerLines.at) })
      .from(ledgerLines)
      .where(and(eq(ledgerLines.accountId, id), gt(ledgerLines.entryId, check?.lastEntryId ?? 0)));
    if (moved?.since) found.push({ branchId, since: moved.since });
  }
  return found;
}
