/** قائمة الدفعات، وعدد ما ينتظر كل خطوة */
import { PAYOUT_VIEWS, type payoutListQuery } from "@dahab/shared";
import { and, asc, desc, eq, gt, inArray, lt, sql } from "drizzle-orm";
import type { z } from "zod";
import { onlyRow, type Tx } from "../../db/client.ts";
import { payouts } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { pageOf } from "../../lib/page.ts";
import { branchNameOf, inBranches } from "../../lib/scope.ts";
import { PAYOUT_IS_OPEN } from "./dues.ts";
import { limitsOf, toPayout } from "./payout-view.ts";

type Query = z.output<typeof payoutListQuery>;

/** ما ينتظر عملاً من الأقدم، فهو الأقرب موعداً. والسجل من الأحدث */
export async function listPayouts(tx: Tx, actor: Actor, query: Query, size: number) {
  const isWaiting = query.view !== undefined && query.view !== "done";
  const rows = await tx
    .select({ row: payouts, branchName: branchNameOf(payouts.branchId) })
    .from(payouts)
    .where(
      and(
        inBranches(actor, payouts.branchId),
        query.branchId ? eq(payouts.branchId, query.branchId) : undefined,
        query.merchantId ? eq(payouts.merchantId, query.merchantId) : undefined,
        query.view ? inArray(payouts.status, [...PAYOUT_VIEWS[query.view]]) : undefined,
        query.cursor ? (isWaiting ? gt : lt)(payouts.id, query.cursor) : undefined,
      ),
    )
    .orderBy(isWaiting ? asc(payouts.id) : desc(payouts.id))
    .limit(size + 1);
  const page = pageOf(rows, ({ row }) => row.id, size);
  const limits = await limitsOf(
    tx,
    page.items.map(({ row }) => row.branchId),
  );
  return {
    ...page,
    items: page.items.map((item) => toPayout(actor, item, limits.get(item.row.branchId) ?? 0)),
  };
}

export async function countPayouts(tx: Tx, actor: Actor, branchId: number | undefined) {
  const inView = (view: "review" | "approve" | "hand") =>
    sql<number>`count(*) filter (where ${inArray(payouts.status, [...PAYOUT_VIEWS[view]])})::int`;
  return onlyRow(
    await tx
      .select({ review: inView("review"), approve: inView("approve"), hand: inView("hand") })
      .from(payouts)
      .where(
        and(
          // المدفوع كل ما دُفع من أول يوم، ولا يُعدّ هنا. بلا هذا يُقرأ كله
          PAYOUT_IS_OPEN,
          inBranches(actor, payouts.branchId),
          branchId ? eq(payouts.branchId, branchId) : undefined,
        ),
      ),
  );
}
