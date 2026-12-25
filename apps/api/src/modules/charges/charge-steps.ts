/** خطوات من يقرر ومن يُحمَّل، بعد فتح الإجراء */
import { CHARGE_ALLOWANCES, type ChargeStepBody } from "@dahab/shared";
import { elevated, type Tx } from "../../db/client.ts";
import type { Actor } from "../../lib/actor.ts";
import { invalidField } from "../../lib/errors.ts";
import { dueAt } from "../../lib/workplace.ts";
import { type CaseRow, handOver } from "../cases/case-file.ts";
import { postFor } from "../cases/case-owner.ts";
import {
  assertFairPlan,
  becomeDebt,
  drop,
  type Plan,
  refund,
  takeInstalment,
} from "./charge-debt.ts";
import { addChargeEvent, type ChargeRow, saveCharge } from "./charge-file.ts";

/** من يقرر: أول درجة فوق الفرع، ثم الإدارة العامة */
export const ABOVE_BRANCH = 2;
export const COMPANY = 3;

/** أثر الخطوة. الحق فيها فُحص قبلها */
export async function take(
  tx: Tx,
  actor: Actor,
  about: CaseRow,
  row: ChargeRow,
  body: ChargeStepBody,
) {
  switch (body.step) {
    case "reply":
      await saveCharge(tx, row.id, { stage: "decision", dueAt: row.decideBy });
      await addChargeEvent(tx, row.id, "reply", actor, { note: body.note });
      return;
    case "decide":
      return decide(tx, actor, row, body);
    case "drop":
      return drop(tx, about, row, actor, body.note);
    case "object":
      return object(tx, actor, about, row, body.note);
    case "review":
      return review(tx, actor, row, body);
    case "agree":
      return agree(tx, actor, about, row, body.paper);
    case "rule":
      return rule(tx, actor, about, row, body);
    case "pay":
    case "deduct":
      return takeInstalment(tx, actor, row, body);
    case "refund":
      return refund(tx, actor, row);
  }
}

const planOf = ({ amount, monthlyWage, instalment }: Plan): Plan => ({
  amount,
  monthlyWage,
  instalment,
});

async function decide(tx: Tx, actor: Actor, row: ChargeRow, body: Plan & { note: string }) {
  await assertFairPlan(tx, row, body, row.value);
  await saveCharge(tx, row.id, {
    ...planOf(body),
    stage: "objection",
    decidedBy: actor.id,
    decidedByName: actor.fullName,
    dueAt: await dueAt(tx, row.branchId, CHARGE_ALLOWANCES.objection),
  });
  await addChargeEvent(tx, row.id, "decide", actor, { amount: body.amount, note: body.note });
}

async function object(tx: Tx, actor: Actor, about: CaseRow, row: ChargeRow, note: string) {
  const due = await dueAt(tx, row.branchId, CHARGE_ALLOWANCES.review);
  await saveCharge(tx, row.id, { stage: "review", dueAt: due });
  await addChargeEvent(tx, row.id, "object", actor, { note });
  if (row.compensationId === null) await passTo(tx, about, row, COMPANY, due);
}

/** الاعتراض لا يزيد ما عليه */
async function review(tx: Tx, actor: Actor, row: ChargeRow, body: Plan & { note: string }) {
  await assertFairPlan(tx, row, body, row.amount ?? 0);
  await saveCharge(tx, row.id, {
    ...planOf(body),
    stage: "consent",
    reviewedBy: actor.id,
    dueAt: null,
  });
  await addChargeEvent(tx, row.id, "review", actor, { amount: body.amount, note: body.note });
}

/** يوافق على المبلغ وأقساطه كما كُتبت في القرار */
async function agree(
  tx: Tx,
  actor: Actor,
  about: CaseRow,
  row: ChargeRow,
  paper: string | null,
): Promise<void> {
  if (actor.id !== row.userId && !paper) {
    throw invalidField("paper", "اكتب رقم الورقة التي وقّعها");
  }
  const { amount, monthlyWage, instalment } = row;
  if (amount === null || monthlyWage === null || instalment === null) {
    throw new Error(`charge ${row.id} has no plan to agree to`);
  }
  await addChargeEvent(tx, row.id, "agree", actor, { amount, paper });
  await becomeDebt(tx, about, row, { amount, monthlyWage, instalment }, actor);
}

async function rule(
  tx: Tx,
  actor: Actor,
  about: CaseRow,
  row: ChargeRow,
  body: Plan & { note: string; paper: string | null },
) {
  if (!body.paper) throw invalidField("paper", "اكتب رقم الحكم");
  await assertFairPlan(tx, row, body, row.value);
  const { amount, paper, note } = body;
  await addChargeEvent(tx, row.id, "rule", actor, { amount, paper, note });
  await becomeDebt(tx, about, row, planOf(body), actor);
}

/** قضية النقص مفتوحة حتى يُحسم التحميل، فتبقى في قائمة من يقرر فيه */
export async function passTo(tx: Tx, about: CaseRow, row: ChargeRow, level: number, due: Date) {
  const post = await elevated(tx, () =>
    postFor(tx, {
      kind: about.kind,
      branchId: about.branchId,
      level,
      except: [row.userId, row.openedBy, row.decidedBy],
      permission: "differences.decide",
    }),
  );
  await handOver(tx, about, post, due);
}
