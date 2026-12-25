/**
 * نقد نقص حُسم ثم وصل: نعكس قيد الحسم بقدر ما وصل، ثم يدخل النقد صندوق من استلمه.
 * ما تحمّله الموظف يسقط أولاً، ويعود إليه ما دفعه منه.
 */
import { boxLine, type Line, type lateCashBody } from "@dahab/shared";
import { and, eq } from "drizzle-orm";
import type { z } from "zod";
import type { Db } from "../../db/client.ts";
import { cases } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { AppError, invalidField, notFound } from "../../lib/errors.ts";
import { boxOf, postEntry } from "../../lib/ledger.ts";
import { relieve } from "../charges/charge-debt.ts";
import { addEvent, lockCase, saveCase } from "./case-file.ts";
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
    const relieved = await relieve(tx, id, amount, actor, note);
    const difference = { account: "difference", userId: row.heldById } as const;
    const undone: Line[] = [
      { account: "employee_debt", userId: row.heldById, change: -relieved },
      { account: "difference_expense", branchId: row.branchId, change: relieved - amount },
      { ...difference, change: amount },
    ];
    const entry = { at: new Date(), branchId: row.branchId, actor, documentId: id, note };
    await postEntry(tx, {
      ...entry,
      kind: "shortage_reopened",
      lines: undone.filter(({ change }) => change !== 0),
    });
    await postEntry(tx, {
      ...entry,
      kind: "shortage_found",
      lines: [boxLine(boxOf(actor), amount), { ...difference, change: -amount }],
    });
    await saveCase(tx, id, { lateCash: row.lateCash + amount });
    await addEvent(tx, id, "late_cash", actor, note);
    await writeAudit(tx, meta, {
      actor,
      action: "cash.shortage_found_later",
      entity: { id, label: row.heldByName ?? "" },
      branchId: row.branchId,
      after: { amount, note },
    });
  });
