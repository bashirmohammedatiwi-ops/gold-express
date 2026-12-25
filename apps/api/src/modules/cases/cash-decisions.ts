/**
 * قرار النقص والزيادة والمندوب الذي انقطع. النقص يبقى باسم صاحبه حتى يُقرر: تتحمله الشركة، أو الموظف، أو يصل النقد.
 * والزيادة أمانة: يوافق المدير على إعادتها، ويصرفها غيره من صندوقه.
 */
import {
  boxLine,
  type CaseDecision,
  type CaseOutcome,
  can,
  type EntryKind,
  type Line,
  type WorkRules,
} from "@dahab/shared";
import { and, eq, isNull } from "drizzle-orm";
import { type Db, elevated, type Tx } from "../../db/client.ts";
import { cases } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { AppError, forbidden, invalidField, notFound } from "../../lib/errors.ts";
import { balance, boxOf, boxTooSmall, postEntry } from "../../lib/ledger.ts";
import { inBranches } from "../../lib/scope.ts";
import { workplaceOf } from "../../lib/workplace.ts";
import { settleAbsent } from "../cash/absence.ts";
import { holdCourier } from "../courier-days/duty.ts";

export type CaseRow = typeof cases.$inferSelect;

/** ما يستطيع هذا المستخدم أن يقرره الآن في هذه القضية */
export function decisionsFor(actor: Actor, row: CaseRow, rules: WorkRules): CaseDecision[] {
  if (row.closedAt || row.kind === "missing" || actor.id === row.heldById) return [];
  const decides = can(actor, "differences.decide");
  if (row.kind === "courier_absent") {
    const mayAt = row.openedAt.getTime() + rules.absenceHours * 3_600_000;
    return decides && Date.now() >= mayAt ? ["settle_absent"] : [];
  }
  // تحميل الموظف يقرره غير مديره المباشر
  const isAbove = actor.scope !== "branch";
  const holdsBox = can(actor, "cash.receive");
  if (row.kind === "cash_shortage") {
    const options: [CaseDecision, boolean][] = [
      ["company_bears", decides && (isAbove || row.value <= rules.waiveLimit)],
      ["employee_bears", decides && isAbove],
      ["cash_found", holdsBox],
    ];
    return options.filter(([, allowed]) => allowed).map(([decision]) => decision);
  }
  if (row.returnApprovedBy === null) return decides ? ["approve_return"] : [];
  // من سجّل الزيادة لا يصرفها
  return holdsBox && actor.id !== row.returnApprovedBy && actor.id !== row.openedBy
    ? ["cash_returned"]
    : [];
}

interface Effect {
  outcome: CaseOutcome;
  kind: EntryKind;
  lines: Line[];
}

export class CashDecisionsService {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  decide(
    actor: Actor,
    id: number,
    { decision, note }: { decision: CaseDecision; note: string | null },
    meta: RequestMeta,
  ): Promise<void> {
    return this.#db.asActor(actor, async (tx) => {
      const row = await lockCase(tx, actor, id);
      const { rules } = await workplaceOf(tx, row.branchId);
      if (!decisionsFor(actor, row, rules).includes(decision)) {
        throw forbidden("هذا القرار ليس لك في هذه القضية");
      }
      if (!note) throw invalidField("note", "اكتب السبب");
      const now = new Date();
      if (decision === "settle_absent") {
        await settleAbsent(tx, actor, holderOf(row), note, meta);
      } else if (decision === "approve_return") {
        await save(tx, id, { returnApprovedBy: actor.id, decisionNote: note });
      } else {
        const { outcome, ...entry } = await effectOf(tx, actor, row, decision);
        await postEntry(tx, {
          ...entry,
          at: now,
          branchId: row.branchId,
          actor,
          documentId: id,
          note,
        });
        await save(tx, id, { outcome, closedAt: now, closedBy: actor.id, decisionNote: note });
      }
      await writeAudit(tx, meta, {
        actor,
        action: "cash.difference_decided",
        entity: { id, label: row.heldByName },
        branchId: row.branchId,
        after: { decision, value: row.value, note },
      });
    });
  }
}

/** تُقرأ في نطاق المستخدم، ثم تُقفل بصلاحية النظام: من يقرر لا يعدّل بقية القضايا */
async function lockCase(tx: Tx, actor: Actor, id: number): Promise<CaseRow> {
  const here = and(eq(cases.id, id), inBranches(actor, cases.branchId));
  const [seen] = await tx
    .select({ kind: cases.kind, heldById: cases.heldById })
    .from(cases)
    .where(here);
  if (!seen) throw notFound("القضية");
  // إقفال نقد المندوب يقفله ثم يغلق قضيته، فالترتيب نفسه هنا
  if (seen.kind === "courier_absent" && seen.heldById) await holdCourier(tx, seen.heldById);
  const [row] = await elevated(tx, () =>
    tx
      .select()
      .from(cases)
      .where(and(eq(cases.id, id), isNull(cases.closedAt)))
      .for("update"),
  );
  if (!row) throw new AppError(409, "case_closed", "أُغلقت هذه القضية");
  return row;
}

const save = (tx: Tx, id: number, values: Partial<typeof cases.$inferInsert>) =>
  elevated(tx, () => tx.update(cases).set(values).where(eq(cases.id, id)));

function holderOf({ id, heldById }: CaseRow): string {
  if (heldById === null) throw new Error(`case ${id} is on no one`);
  return heldById;
}

async function effectOf(
  tx: Tx,
  actor: Actor,
  row: CaseRow,
  decision: Exclude<CaseDecision, "approve_return" | "settle_absent">,
): Promise<Effect> {
  const { branchId, value } = row;
  const box = boxOf(actor);
  if (decision === "cash_returned") {
    if ((await balance(tx, "cash_box", box)) < value) throw boxTooSmall();
    return {
      outcome: "cash_returned",
      kind: "surplus_returned",
      lines: [{ account: "customer_deposit", branchId, change: -value }, boxLine(box, -value)],
    };
  }
  const userId = holderOf(row);
  const settled: Line = { account: "difference", userId, change: -value };
  switch (decision) {
    case "company_bears":
      return {
        outcome: "company_bears",
        kind: "shortage_by_company",
        lines: [{ account: "difference_expense", branchId, change: value }, settled],
      };
    case "employee_bears":
      return {
        outcome: "employee_bears",
        kind: "shortage_by_employee",
        lines: [{ account: "employee_debt", userId, change: value }, settled],
      };
    case "cash_found":
      return {
        outcome: "cash_found",
        kind: "shortage_found",
        lines: [boxLine(box, value), settled],
      };
  }
}
