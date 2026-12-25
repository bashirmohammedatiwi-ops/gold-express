/**
 * نقد نقص حُسم ثم وصل: نعكس قيد الحسم بقدر ما وصل، ثم يدخل النقد صندوق من استلمه.
 * ما تحمّله الموظف يسقط أولاً، ويعود إليه ما دفعه منه.
 */
import { boxLine, type Line, type lateCashBody } from "@dahab/shared";
import { and, eq } from "drizzle-orm";
import type { z } from "zod";
import type { Db, Tx } from "../../db/client.ts";
import { cases } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { AppError, invalidField, notFound } from "../../lib/errors.ts";
import { boxOf, postEntry } from "../../lib/ledger.ts";
import { relieve } from "../charges/charge-debt.ts";
import { addEvent, type CaseRow, lockCase, saveCase } from "./case-file.ts";
import { casesInScope, lateCashLeft } from "./case-rules.ts";

type Body = z.output<typeof lateCashBody>;

export const receiveLateCash = (
  db: Db,
  actor: Actor,
  id: number,
  { amount, remaining, note }: Body,
  meta: RequestMeta,
): Promise<void> =>
  db.asActor(actor, async (tx) => {
    const [seen] = await tx
      .select({ id: cases.id })
      .from(cases)
      .where(and(eq(cases.id, id), casesInScope(actor)));
    if (!seen) throw notFound("القضية");
    const row = await lockCase(tx, id);
    const left = lateCashLeft(actor, row);
    if (left === null || row.heldById === null) {
      throw new AppError(409, "nothing_missing", "لا نقص محسوم في هذه القضية ينتظر نقداً");
    }
    if (remaining !== left) throw new AppError(409, "changed", "تغيّر ما بقي منها. راجع المبلغ");
    if (amount > left) throw invalidField("amount", "أكثر مما نقص");
    await reopenShortage(tx, actor, row, amount, note);
    await addEvent(tx, id, "late_cash", actor, note);
    await postEntry(tx, {
      kind: "shortage_found",
      at: new Date(),
      branchId: row.branchId,
      actor,
      documentId: id,
      note,
      lines: [
        boxLine(boxOf(actor), amount),
        { account: "difference", userId: row.heldById, change: -amount },
      ],
    });
    await writeAudit(tx, meta, {
      actor,
      action: "cash.shortage_found_later",
      entity: { id, label: row.heldByName ?? "" },
      branchId: row.branchId,
      after: { amount, note },
    });
  });

/** يعكس قيد الحسم بقدر ما ظهر، فيعود فرقاً باسم صاحبه. من يناديها يقفله بما ظهر */
export async function reopenShortage(
  tx: Tx,
  actor: Actor,
  row: CaseRow,
  amount: number,
  note: string,
): Promise<void> {
  if (row.heldById === null) throw new Error(`shortage ${row.id} is on no one`);
  const relieved = await relieve(tx, row.id, amount, actor, note);
  const undone: Line[] = [
    { account: "employee_debt", userId: row.heldById, change: -relieved },
    { account: "difference_expense", branchId: row.branchId, change: relieved - amount },
    { account: "difference", userId: row.heldById, change: amount },
  ];
  await postEntry(tx, {
    kind: "shortage_reopened",
    at: new Date(),
    branchId: row.branchId,
    actor,
    documentId: row.id,
    note,
    lines: undone.filter(({ change }) => change !== 0),
  });
  await saveCase(tx, row.id, { lateCash: row.lateCash + amount });
}
