/**
 * ما يفعله الوقت في السلف: كل دقيقة يُخصم نصيبها مما وصل ماله وتسقط موافقة لم تُصرف،
 * وكل يوم يُقارن الباقي بالسقف، وبعد المدة تُفتح قضية دين. كل سلفة في معاملتها.
 */
import { advanceTooBig } from "@dahab/shared";
import { and, asc, eq, gt, isNull, lt, or, type SQL, sql } from "drizzle-orm";
import type { Db, Tx } from "../../db/client.ts";
import { onlyRow } from "../../db/client.ts";
import { advances, merchantDues, merchants } from "../../db/schema/index.ts";
import { allOf, BATCH, drain } from "../../lib/in-turn.ts";
import { workplaceOf } from "../../lib/workplace.ts";
import { openCase } from "../cases/case-file.ts";
import { IS_READY, lockMerchantMoney } from "../payouts/dues.ts";
import { type AdvanceRow, logAdvance, remainingOf, saveAdvance } from "./advance-file.ts";
import { standingOf } from "./quote.ts";
import { IS_OURS, isFull, repayFromShipments, takeEverything } from "./repay.ts";

const DAY = 86_400_000;

const HAS_NEW_MONEY = and(
  eq(advances.status, "open"),
  sql`exists (select 1 from ${merchantDues} where ${merchantDues.merchantId} = ${advances.merchantId}
    and ${IS_READY} and ${IS_OURS} and ${merchantDues.amount} > 0 and ${merchantDues.advanceId} is null)`,
);
const isLate = () => and(eq(advances.status, "approved"), lt(advances.payBy, new Date()));
const notCheckedToday = () => {
  const yesterday = new Date(Date.now() - DAY);
  return and(
    eq(advances.status, "open"),
    or(isNull(advances.checkedAt), lt(advances.checkedAt, yesterday)),
  );
};

export async function advanceClock(db: Db): Promise<void> {
  await allOf(
    () => each(db, HAS_NEW_MONEY, (tx, { merchantId }) => repayFromShipments(tx, merchantId)),
    () => each(db, isLate(), lapse),
  );
}

async function lapse(tx: Tx, row: AdvanceRow): Promise<void> {
  await saveAdvance(tx, row.id, { status: "lapsed", endedAt: new Date() });
  await logAdvance(tx, row, null, { event: "lapsed", action: "advance.lapsed" });
}

export const checkAdvances = (db: Db): Promise<void> => each(db, notCheckedToday(), checkOne);

function each(
  db: Db,
  where: SQL | undefined,
  act: (tx: Tx, row: AdvanceRow) => Promise<void>,
): Promise<void> {
  const page = (after: number) =>
    db.asSystem((tx) =>
      tx
        .select({ id: advances.id, merchantId: advances.merchantId })
        .from(advances)
        .where(and(where, gt(advances.id, after)))
        .orderBy(asc(advances.id))
        .limit(BATCH),
    );
  return drain(page, ({ id, merchantId }) =>
    db.asSystem(async (tx) => {
      await lockMerchantMoney(tx, merchantId);
      // قد تغيّرت بعد أن قُرئت، أو سبق إليها سيرفر آخر
      const [row] = await tx
        .select()
        .from(advances)
        .where(and(eq(advances.id, id), where));
      if (row) await act(tx, row);
    }),
  );
}

async function checkOne(tx: Tx, row: AdvanceRow): Promise<void> {
  const { rules } = await workplaceOf(tx, row.branchId);
  await saveAdvance(tx, row.id, { checkedAt: new Date() });
  const merchant = onlyRow(
    await tx.select().from(merchants).where(eq(merchants.id, row.merchantId)),
  );
  if (!isFull(row)) {
    const { quote } = await standingOf(tx, merchant);
    if (advanceTooBig({ remaining: remainingOf(row), amount: row.amount }, quote.ceiling, rules)) {
      await takeEverything(tx, row, "shrunk");
    }
  }
  const age = row.paidAt ? Date.now() - row.paidAt.getTime() : 0;
  if (row.caseId !== null || age < rules.advanceCaseDays * DAY) return;
  const caseId = await openCase(tx, {
    kind: "merchant_debt",
    merchantId: row.merchantId,
    branchId: row.branchId,
    value: remainingOf(row),
    note: `سلفة رقم ${row.id} لم تُسدد خلال ${rules.advanceCaseDays} يوماً`,
    actor: null,
  });
  await saveAdvance(tx, row.id, { caseId });
  await logAdvance(tx, row, null, { event: "case_opened", note: `القضية ${caseId}` });
}
