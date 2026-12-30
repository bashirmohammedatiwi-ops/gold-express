/** ما على الفرع توريده: ما في صناديقه، ناقص ما يبقى فيه */
import { type RemitPlan, type RemitSums, requiredOf } from "@dahab/shared";
import { and, desc, eq, gt, inArray, isNotNull, isNull, type SQL, sql } from "drizzle-orm";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import { type Db, elevated, onlyRow, type Tx } from "../../db/client.ts";
import { accounts, boxFlags, cashTransfers, payouts } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { receivesCash } from "../../lib/hidden-cash.ts";
import { lockBoxes } from "../../lib/ledger.ts";
import { workplaceOf } from "../../lib/workplace.ts";
import { branchName } from "../organization/branches.service.ts";

async function total(tx: Tx, table: PgTable, column: PgColumn, where: SQL | undefined) {
  const { sum } = onlyRow(
    await tx
      .select({ sum: sql<number>`coalesce(sum(${column}), 0)`.mapWith(Number) })
      .from(table)
      .where(where),
  );
  return sum;
}

/** دفعات ستخرج من الصندوق قبل التوريد القادم، وحركات تنتظر توضيحاً */
const heldBack = (tx: Tx, branchId: number) =>
  elevated(tx, async () => ({
    payouts: await total(
      tx,
      payouts,
      payouts.amount,
      and(eq(payouts.branchId, branchId), inArray(payouts.status, ["reviewed", "approved"])),
    ),
    flagged: await total(
      tx,
      boxFlags,
      boxFlags.amount,
      and(eq(boxFlags.branchId, branchId), isNull(boxFlags.clearedAt), gt(boxFlags.amount, 0)),
    ),
  }));

/** يقفل صناديق الفرع، فلا يتحرك رصيدها بين الحساب وكتابة العدّ */
export async function remitSums(tx: Tx, branchId: number, senderId: string): Promise<RemitSums> {
  const boxes = await lockBoxes(tx, eq(accounts.branchId, branchId));
  const { rules } = await workplaceOf(tx, branchId);
  return {
    boxes: boxes.reduce((sum, { balance }) => sum + balance, 0),
    own: boxes.find(({ ownerId }) => ownerId === senderId)?.balance ?? 0,
    float: rules.operatingFloat,
    ...(await heldBack(tx, branchId)),
  };
}

/** أمام من يعتمد التوريد. من يعدّ لا يرى المبلغ، ويرى فقط أن النقد تجاوز حده */
export const remitPlan = (db: Db, actor: Actor, branchId: number): Promise<RemitPlan> =>
  db.asActor(actor, async (tx) => {
    await branchName(tx, branchId);
    const { rules } = await workplaceOf(tx, branchId);
    const boxes = await elevated(tx, () =>
      total(
        tx,
        accounts,
        accounts.balance,
        and(eq(accounts.kind, "cash_box"), eq(accounts.branchId, branchId)),
      ),
    );
    const sums = { boxes, float: rules.operatingFloat, ...(await heldBack(tx, branchId)) };
    const remits = and(eq(cashTransfers.branchId, branchId), eq(cashTransfers.kind, "remit"));
    const [open] = await tx
      .select({ id: cashTransfers.id })
      .from(cashTransfers)
      .where(and(remits, inArray(cashTransfers.status, ["approved", "counted"])));
    const [last] = await tx
      .select({ sentAt: cashTransfers.sentAt })
      .from(cashTransfers)
      .where(and(remits, isNotNull(cashTransfers.sentAt)))
      .orderBy(desc(cashTransfers.id))
      .limit(1);
    const isHidden = receivesCash(actor);
    return {
      sums: isHidden ? null : sums,
      required: isHidden ? null : requiredOf({ ...sums, own: boxes }),
      isOverLimit: boxes > rules.branchCashLimit,
      openTransferId: open?.id ?? null,
      lastSentAt: last?.sentAt?.toISOString() ?? null,
    };
  });
