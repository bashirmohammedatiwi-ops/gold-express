/** خطوات تحميل موظف مبلغاً، من إبلاغه بالسبب حتى موافقته المكتوبة أو الحكم */
import {
  type AuditAction,
  CHARGE_ALLOWANCES,
  type ChargeStep,
  type ChargeStepBody,
  type chargeBody,
} from "@dahab/shared";
import { and, asc, eq, gt, isNotNull, lt, type SQL, sql } from "drizzle-orm";
import type { z } from "zod";
import { type Db, elevated, type Tx } from "../../db/client.ts";
import { cases, charges, roles } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { AppError, forbidden, invalidField, notFound } from "../../lib/errors.ts";
import { allOf, BATCH, drain } from "../../lib/in-turn.ts";
import { findPerson, type Person } from "../../lib/people.ts";
import { dueAt } from "../../lib/workplace.ts";
import { addEvent, type CaseRow, handOver, lockCase, saveCase } from "../cases/case-file.ts";
import { postFor } from "../cases/case-owner.ts";
import { casesInScope } from "../cases/case-rules.ts";
import {
  assertFairPlan,
  assertNotCounting,
  becomeDebt,
  drop,
  type Plan,
  refund,
  takeInstalment,
} from "./charge-debt.ts";
import {
  addCharge,
  addChargeEvent,
  type ChargeRow,
  lockCharge,
  saveCharge,
} from "./charge-file.ts";
import { chargeStepsFor } from "./charge-rules.ts";
import { chargeableOf } from "./chargeable.ts";

type Body = z.output<typeof chargeBody>;

const AUDITED: Record<ChargeStep, AuditAction> = {
  reply: "charge.replied",
  decide: "charge.decided",
  drop: "charge.dropped",
  object: "charge.objected",
  review: "charge.decided",
  agree: "charge.agreed",
  rule: "charge.ruled",
  pay: "charge.paid",
  deduct: "charge.paid",
  refund: "charge.refunded",
};
/** أول درجة فوق الفرع */
const ABOVE_BRANCH = 2;
const COMPANY = 3;

export class ChargesService {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  open(actor: Actor, caseId: number, body: Body, meta: RequestMeta): Promise<number> {
    return this.#db.asActor(actor, async (tx) => {
      const [seen] = await tx
        .select({ id: cases.id })
        .from(cases)
        .where(and(eq(cases.id, caseId), casesInScope(actor)));
      if (!seen) throw notFound("القضية");
      const about = await lockCase(tx, caseId);
      const possible = await chargeableOf(tx, actor, about);
      if (!possible) {
        throw new AppError(409, "not_chargeable", "لا يمكن تحميل موظف بسبب هذه القضية الآن");
      }
      const { fullName: userName, isManager: isAboutManager } = await employeeFor(
        tx,
        actor,
        about,
        body.userId,
      );
      const { compensationId, branchId, value } = possible;
      const row = await addCharge(tx, {
        ...body,
        caseId,
        compensationId,
        userName,
        branchId,
        isPrivate: about.isPrivate,
        isAboutManager,
        value,
        dueAt: await dueAt(tx, branchId, CHARGE_ALLOWANCES.reply),
        decideBy: await dueAt(tx, branchId, CHARGE_ALLOWANCES.decision),
        openedBy: actor.id,
        openedByName: actor.fullName,
      });
      await addChargeEvent(tx, row.id, "opened", actor, { note: body.reason });
      await addEvent(tx, caseId, "charge", actor, `${userName}: ${body.reason}`);
      if (row.compensationId === null) {
        await saveCase(tx, caseId, { stage: "decided", waitingFor: null, waitingSince: null });
        await passTo(tx, about, row, isAboutManager ? COMPANY : ABOVE_BRANCH, row.decideBy);
      }
      await this.#audit(tx, meta, actor, row, "charge.opened", { note: body.reason });
      return row.id;
    });
  }

  step(actor: Actor, id: number, body: ChargeStepBody, meta: RequestMeta): Promise<void> {
    return this.#db.asActor(actor, async (tx) => {
      const [seen] = await tx
        .select({ caseId: charges.caseId, userId: charges.userId })
        .from(charges)
        .where(eq(charges.id, id));
      if (!seen) throw notFound("الإجراء");
      if (body.step === "deduct") await assertNotCounting(tx, seen.userId);
      const about = await lockCase(tx, seen.caseId);
      const row = await lockCharge(tx, eq(charges.id, id));
      if (!row) throw notFound("الإجراء");
      if (!chargeStepsFor(actor, row).includes(body.step)) {
        throw forbidden("هذه الخطوة ليست لك في هذا الإجراء الآن");
      }
      await take(tx, actor, about, row, body);
      const { step: _, ...written } = body;
      await this.#audit(tx, meta, actor, row, AUDITED[body.step], written);
    });
  }

  /** كل دقيقة: مهلة رد انتهت فيُقرر بلا رد، ومهلة اعتراض انتهت فيصير القرار نهائياً */
  async tick(): Promise<void> {
    await allOf(
      () => this.#each("reply", withoutReply),
      () => this.#each("objection", becomeFinal),
    );
  }

  #each(stage: "reply" | "objection", act: (tx: Tx, row: ChargeRow) => Promise<unknown>) {
    const ended = and(eq(charges.stage, stage), isNotNull(charges.dueAt), lt(charges.dueAt, NOW));
    const page = (after: number) =>
      this.#db.asSystem((tx) =>
        tx
          .select({ id: charges.id })
          .from(charges)
          .where(and(ended, gt(charges.id, after)))
          .orderBy(asc(charges.id))
          .limit(BATCH),
      );
    return drain(page, ({ id }) =>
      this.#db.asSystem(async (tx) => {
        const row = await lockCharge(tx, and(eq(charges.id, id), ended) as SQL);
        if (row) await act(tx, row);
      }),
    );
  }

  #audit(
    tx: Tx,
    meta: RequestMeta,
    actor: Actor,
    row: ChargeRow,
    action: AuditAction,
    after: object,
  ): Promise<void> {
    return writeAudit(tx, meta, {
      actor,
      action,
      entity: { id: row.id, label: row.userName },
      branchId: row.branchId,
      isPrivate: row.isPrivate || row.isAboutManager,
      after: { ...after },
    });
  }
}

const NOW = sql`now()`;

async function withoutReply(tx: Tx, row: ChargeRow): Promise<void> {
  await saveCharge(tx, row.id, { stage: "decision", dueAt: row.decideBy });
  await addChargeEvent(tx, row.id, "no_reply", null);
}

async function becomeFinal(tx: Tx, row: ChargeRow): Promise<void> {
  await saveCharge(tx, row.id, { stage: "consent", dueAt: null });
  await addChargeEvent(tx, row.id, "accepted", null);
}

async function take(tx: Tx, actor: Actor, about: CaseRow, row: ChargeRow, body: ChargeStepBody) {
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
async function passTo(tx: Tx, about: CaseRow, row: ChargeRow, level: number, due: Date) {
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

/** نقص النقد على من كان بعهدته. والتعويض على أي موظف يراه من يفتح الإجراء، غير نفسه */
async function employeeFor(tx: Tx, actor: Actor, about: CaseRow, userId: string): Promise<Person> {
  if (about.kind === "cash_shortage" && userId !== about.heldById) {
    throw invalidField("userId", "النقص مسجل على شخص آخر");
  }
  if (userId === actor.id) throw forbidden("لا تفتح إجراء على نفسك");
  const person = await findPerson(tx, userId, eq(roles.isStaff, true));
  if (!person) throw invalidField("userId", "اختر موظفاً من فرعك");
  return person;
}
