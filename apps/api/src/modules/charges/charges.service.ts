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
import type { Db, Tx } from "../../db/client.ts";
import { cases, charges, roles } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { AppError, forbidden, invalidField, notFound } from "../../lib/errors.ts";
import { allOf, BATCH, drain } from "../../lib/in-turn.ts";
import { findPerson, type Person } from "../../lib/people.ts";
import { dueAt } from "../../lib/workplace.ts";
import { addEvent, type CaseRow, lockCase, saveCase } from "../cases/case-file.ts";
import { casesInScope } from "../cases/case-rules.ts";
import { assertNotCounting } from "./charge-debt.ts";
import {
  addCharge,
  addChargeEvent,
  type ChargeRow,
  lockCharge,
  saveCharge,
} from "./charge-file.ts";
import { chargeStepsFor } from "./charge-rules.ts";
import { ABOVE_BRANCH, COMPANY, passTo, take } from "./charge-steps.ts";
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
