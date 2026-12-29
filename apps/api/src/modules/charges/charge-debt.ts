/** ما على الموظف بعد أن صار ديناً: قيده، وأقساطه، وما يسقط عنه إذا وُجد النقد أو البضاعة */
import {
  boxLine,
  type ChargeStage,
  compensationChargedLines,
  isBeforeDebt,
  mostPerMonth,
  remainingOf,
  reversed,
  shortageChargedLines,
  stageOfDebt,
} from "@dahab/shared";
import { and, eq, gte, inArray, ne, type SQL, sql } from "drizzle-orm";
import { elevated, onlyRow, type Tx } from "../../db/client.ts";
import { chargeEvents, charges } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { AppError, invalidField } from "../../lib/errors.ts";
import { balance, boxOf, boxTooSmall, lockBox, postEntry } from "../../lib/ledger.ts";
import { type CaseRow, closeCase, type Who } from "../cases/case-file.ts";
import { openClosing } from "../cash/closing-steps.ts";
import { holdCourier } from "../courier-days/duty.ts";
import { addChargeEvent, type ChargeRow, lockCharge, saveCharge } from "./charge-file.ts";

export interface Plan {
  amount: number;
  monthlyWage: number;
  instalment: number;
}

/** أقساط كل ما عليه معاً لا تتجاوز خُمس أجره. ما وُضعت خطته ولم يوافق عليها بعد محسوب أيضاً */
export async function assertFairPlan(tx: Tx, row: ChargeRow, plan: Plan, most: number) {
  if (plan.amount > most) {
    throw invalidField("amount", `أكثر ما يمكن أن يتحمله ${most.toLocaleString("en")} د.ع`);
  }
  if (plan.instalment > plan.amount) throw invalidField("instalment", "أكبر من المبلغ نفسه");
  await lockDebts(tx, row.userId);
  const { others } = onlyRow(
    await elevated(tx, () =>
      tx
        .select({
          others: sql<number>`coalesce(sum(${charges.instalment}), 0)`.mapWith(Number),
        })
        .from(charges)
        .where(
          and(
            eq(charges.userId, row.userId),
            ne(charges.id, row.id),
            inArray(charges.stage, ["objection", "review", "consent", "instalments"]),
          ),
        ),
    ),
  );
  const free = Math.max(0, mostPerMonth(plan.monthlyWage) - others);
  if (plan.instalment > free) {
    throw invalidField("instalment", `أقصى قسط له في الشهر ${free.toLocaleString("en")} د.ع`);
  }
}

const lockDebts = (tx: Tx, userId: string) =>
  tx.execute(sql`select pg_advisory_xact_lock(hashtext('charges_of'), hashtext(${userId}))`);

/** وافق أو صدر حكم: يصير المبلغ ديناً عليه، وما بقي من النقص على الشركة */
export async function becomeDebt(
  tx: Tx,
  about: CaseRow,
  row: ChargeRow,
  { amount, instalment, monthlyWage }: Plan,
  actor: Actor,
): Promise<void> {
  const at = new Date();
  const entry = { at, branchId: row.branchId, actor, note: row.reason, documentId: row.id };
  if (row.compensationId === null) {
    const lines = shortageChargedLines(row.userId, row.branchId, row.value, amount);
    await postEntry(tx, { ...entry, kind: "shortage_by_employee", lines });
    await closeCase(tx, about, { outcome: "employee_bears", actor, note: null });
  } else {
    await postEntry(tx, {
      ...entry,
      kind: "compensation_charged",
      lines: compensationChargedLines(row.userId, branchOf(row), amount),
    });
  }
  await saveCharge(tx, row.id, {
    ...{ amount, instalment, monthlyWage },
    stage: "instalments",
    owedAt: at,
    dueAt: monthsAfter(at, 1),
  });
}

/** لا يتحمل شيئاً. نقص النقد يصير على الشركة وتُغلق قضيته، والتعويض عليها من قبل */
export async function drop(
  tx: Tx,
  about: CaseRow,
  row: ChargeRow,
  actor: Who,
  note: string,
): Promise<void> {
  await saveCharge(tx, row.id, { stage: "dropped", dueAt: null });
  await addChargeEvent(tx, row.id, "drop", actor, { note });
  if (row.compensationId !== null || about.closedAt) return;
  await postEntry(tx, {
    kind: "shortage_by_company",
    at: new Date(),
    branchId: row.branchId,
    actor,
    lines: shortageChargedLines(row.userId, row.branchId, row.value, 0),
    documentId: about.id,
    note,
  });
  await closeCase(tx, about, { outcome: "company_bears", actor, note });
}

/** قسط نقداً في صندوق من استلمه، أو من عمولته المستحقة */
export async function takeInstalment(
  tx: Tx,
  actor: Actor,
  row: ChargeRow,
  { step, amount, remaining }: { step: "pay" | "deduct"; amount: number; remaining: number },
): Promise<void> {
  if (remaining !== remainingOf(row)) {
    throw new AppError(409, "changed", "تغيّر المتبقي عليه. راجع المبلغ من جديد");
  }
  if (amount > remaining) throw invalidField("amount", "أكثر مما بقي عليه");
  if (step === "deduct") await assertDeductible(tx, row, amount);
  await postEntry(tx, {
    kind: "charge_paid",
    at: new Date(),
    branchId: row.branchId,
    actor,
    documentId: row.id,
    lines: [
      step === "pay"
        ? boxLine(boxOf(actor), amount)
        : { account: "courier_commission", userId: row.userId, change: -amount },
      { account: "employee_debt", userId: row.userId, change: -amount },
    ],
  });
  await addChargeEvent(tx, row.id, step, actor, { amount });
  await settle(tx, row, { paid: row.paid + amount });
}

/** ت12 و: نقد وضعه المندوب من ماله وبقي أمانة، ووافق كتابةً أن يسدد ما عليه */
export async function repayFromDeposit(
  tx: Tx,
  actor: Actor,
  about: CaseRow,
  amount: number,
  { paper, note }: { paper: string; note: string },
): Promise<void> {
  const row =
    about.heldById === null
      ? undefined
      : await lockCharge(
          tx,
          and(eq(charges.userId, about.heldById), eq(charges.stage, "instalments")) as SQL,
        );
  if (!row) throw new AppError(409, "no_debt", "ليس على هذا المندوب ما يسدده");
  if (amount > remainingOf(row)) {
    throw invalidField("amount", `بقي عليه ${remainingOf(row).toLocaleString("en")} د.ع فقط`);
  }
  await postEntry(tx, {
    kind: "charge_paid",
    at: new Date(),
    branchId: about.branchId,
    actor,
    documentId: row.id,
    lines: [
      { account: "customer_deposit", branchId: about.branchId, change: -amount },
      { account: "employee_debt", userId: row.userId, change: -amount },
    ],
    note,
  });
  await addChargeEvent(tx, row.id, "from_deposit", actor, { amount, paper, note });
  await settle(tx, row, { paid: row.paid + amount });
}

/** إقفاله ثبّت عمولته واحتسبها له من النقد، فلا يُخصم منها حتى ينتهي. يُنادى قبل قفل القضية */
export async function assertNotCounting(tx: Tx, userId: string): Promise<void> {
  await holdCourier(tx, userId);
  if (await openClosing(tx, userId)) {
    throw new AppError(409, "counting_open", "نقده يُعدّ الآن وعمولته محسوبة فيه. انتظر حتى يُستلم");
  }
}

/** الخصم من الأجر وحده يحكمه الخُمس. ومن يدفع من جيبه يدفع ما يشاء */
async function assertDeductible(tx: Tx, row: ChargeRow, amount: number) {
  await lockDebts(tx, row.userId);
  const earned = await balance(tx, "courier_commission", { userId: row.userId });
  if (amount > earned) {
    throw invalidField("amount", `عمولته المستحقة الآن ${earned.toLocaleString("en")} د.ع`);
  }
  const { taken } = onlyRow(
    await elevated(tx, () =>
      tx
        .select({ taken: sql<number>`coalesce(sum(${chargeEvents.amount}), 0)`.mapWith(Number) })
        .from(chargeEvents)
        .innerJoin(charges, eq(charges.id, chargeEvents.chargeId))
        .where(
          and(
            eq(charges.userId, row.userId),
            eq(chargeEvents.kind, "deduct"),
            gte(
              chargeEvents.at,
              sql`date_trunc('month', now() at time zone 'Asia/Baghdad') at time zone 'Asia/Baghdad'`,
            ),
          ),
        ),
    ),
  );
  const free = Math.max(0, mostPerMonth(row.monthlyWage ?? 0) - taken);
  if (amount > free) {
    throw invalidField("amount", `بقي من خُمس أجره هذا الشهر ${free.toLocaleString("en")} د.ع`);
  }
}

/** دفع أكثر مما ثبت عليه بعد أن وُجد النقد، فيعود إليه من صندوق من يصرفه */
export async function refund(tx: Tx, actor: Actor, row: ChargeRow): Promise<void> {
  const amount = -remainingOf(row);
  const box = boxOf(actor);
  if ((await lockBox(tx, box)) < amount) throw boxTooSmall();
  await postEntry(tx, {
    kind: "charge_refunded",
    at: new Date(),
    branchId: row.branchId,
    actor,
    documentId: row.id,
    lines: [
      boxLine(box, -amount),
      { account: "employee_debt", userId: row.userId, change: amount },
    ],
  });
  await addChargeEvent(tx, row.id, "refund", actor, { amount });
  await settle(tx, row, { paid: row.paid - amount });
}

/**
 * وُجد النقد أو البضاعة: يسقط عنه بقدر ما وُجد، ويعود إليه ما دفعه زيادة. يرجع ما سقط.
 * قيد النقص يكتبه من استلم النقد، وقيد التعويض هنا. من يناديها أقفل القضية.
 */
export async function relieve(
  tx: Tx,
  caseId: number,
  found: number,
  actor: Who,
  note: string,
): Promise<number> {
  const row = await lockCharge(tx, eq(charges.caseId, caseId));
  if (!row || row.stage === "dropped") return 0;
  if (isBeforeDebt(row.stage)) {
    await saveCharge(tx, row.id, { stage: "dropped", dueAt: null });
    await addChargeEvent(tx, row.id, "drop", actor, { note });
    return 0;
  }
  const amount = Math.min(found, (row.amount ?? 0) - row.relieved);
  if (amount === 0) return 0;
  if (row.compensationId !== null) {
    await postEntry(tx, {
      kind: "charge_relieved",
      at: new Date(),
      branchId: row.branchId,
      actor,
      documentId: row.id,
      lines: reversed(compensationChargedLines(row.userId, branchOf(row), amount)),
      note,
    });
  }
  await addChargeEvent(tx, row.id, "relieved", actor, { amount, note });
  await settle(tx, row, { relieved: row.relieved + amount });
  return amount;
}

/** عاد جزء من القيمة قبل أن يصير المبلغ ديناً: لا يُحمّل أكثر مما بقي منها */
export async function lowerClaim(
  tx: Tx,
  caseId: number,
  left: number,
  actor: Who,
  note: string,
): Promise<void> {
  const row = await lockCharge(tx, eq(charges.caseId, caseId));
  if (!row || !isBeforeDebt(row.stage)) return;
  if (left === 0) {
    await relieve(tx, caseId, 0, actor, note);
    return;
  }
  await saveCharge(tx, row.id, {
    value: left,
    amount: row.amount && Math.min(row.amount, left),
    instalment: row.instalment && Math.min(row.instalment, left),
  });
  await addChargeEvent(tx, row.id, "relieved", actor, { note });
}

async function settle(tx: Tx, row: ChargeRow, change: { paid: number } | { relieved: number }) {
  const debt = { ...row, ...change };
  const stage: ChargeStage = stageOfDebt(debt);
  const covered = Math.floor((debt.paid + debt.relieved) / (row.instalment ?? 1));
  await saveCharge(tx, row.id, {
    ...change,
    stage,
    dueAt: stage === "instalments" && row.owedAt ? monthsAfter(row.owedAt, covered + 1) : null,
  });
}

function branchOf({ id, branchId }: ChargeRow): number {
  if (branchId === null) throw new Error(`charge ${id} has no branch to recover for`);
  return branchId;
}

/** 31 كانون الثاني بعد شهر آخر يوم في شباط */
export function monthsAfter(from: Date, count: number): Date {
  const next = new Date(from);
  next.setUTCMonth(next.getUTCMonth() + count);
  if (next.getUTCDate() !== from.getUTCDate()) next.setUTCDate(0);
  return next;
}
