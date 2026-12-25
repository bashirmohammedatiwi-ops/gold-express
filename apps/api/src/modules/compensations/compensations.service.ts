/** خطوات التعويض: يُقترح، ويوافق عليه غير من اقترحه، ثم يقبله التاجر أو يعترض، ثم يدخل مستحقه */
import {
  type AuditAction,
  type CompensationStep,
  type compensationBody,
  type compensationStepBody,
  isFeeReason,
  isTotalLoss,
  problemOf,
} from "@dahab/shared";
import { and, eq, notInArray, type SQL, sql } from "drizzle-orm";
import type { z } from "zod";
import { type Db, elevated, onlyRow, type Tx } from "../../db/client.ts";
import { cases, compensations, shipments } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { AppError, forbidden, invalidField, notFound } from "../../lib/errors.ts";
import { workplaceOf } from "../../lib/workplace.ts";
import { addEvent, caseClosed, closeCase, lockCase, saveCase } from "../cases/case-file.ts";
import { casesInScope } from "../cases/case-rules.ts";
import { lockMerchantMoney } from "../payouts/dues.ts";
import type { OperationsService } from "../shipments/operations.service.ts";
import { SHIPMENT_LOCK, type ShipmentRow } from "../shipments/shipment-row.ts";
import {
  addStep,
  isFoundCase,
  neededFor,
  payOut,
  propose,
  readFile,
  saveCompensation,
  sendToJudge,
  settleCase,
  takeBack,
} from "./compensation-file.ts";
import {
  approvalsOf,
  type CompensationRow,
  compensationStepsFor,
  type File,
  neededScope,
} from "./compensation-rules.ts";

type Body = z.output<typeof compensationBody>;
type StepBody = z.output<typeof compensationStepBody>;

const AUDITED: Record<CompensationStep, AuditAction> = {
  approve: "compensation.approved",
  reject: "compensation.rejected",
  accept: "compensation.paid",
  object: "compensation.objected",
  revise: "compensation.proposed",
  take_back: "compensation.taken_back",
  keep: "compensation.paid",
};

export class CompensationsService {
  readonly #db: Db;
  readonly #operations: OperationsService;

  constructor(db: Db, operations: OperationsService) {
    this.#db = db;
    this.#operations = operations;
  }

  propose(actor: Actor, caseId: number, body: Body, meta: RequestMeta): Promise<number> {
    return this.#db.asActor(actor, async (tx) => {
      const [seen] = await tx
        .select({ id: cases.id, shipmentId: cases.shipmentId })
        .from(cases)
        .where(and(eq(cases.id, caseId), casesInScope(actor)));
      if (!seen) throw notFound("القضية");
      if (seen.shipmentId === null) throw notForThis();
      const shipment = await lockById(tx, seen.shipmentId);
      const about = await lockCase(tx, caseId);
      if (about.closedAt) throw caseClosed();
      if (!problemOf(about.kind).compensates) throw notForThis();
      if (about.heldById === actor.id) throw forbidden("أنت طرف في هذه القضية");
      assertFair(shipment, body);
      await assertFirst(tx, shipment.id, body);
      const row = await propose(tx, about, shipment, {
        ...body,
        involvesManager: about.isPrivate,
        actor,
      });
      await this.#audit(tx, meta, actor, row, "compensation.proposed", body.note);
      return row.id;
    });
  }

  step(actor: Actor, id: number, body: StepBody, meta: RequestMeta): Promise<void> {
    return this.#db.asActor(actor, async (tx) => {
      const file = await lockFile(tx, eq(compensations.id, id), casesInScope(actor));
      if (!compensationStepsFor(actor, file).includes(body.step)) {
        throw forbidden("هذه الخطوة ليست لك في هذا التعويض");
      }
      const row = await this.#take(tx, actor, file, body);
      await this.#audit(tx, meta, actor, row, AUDITED[body.step], body.note);
    });
  }

  /** لم يجب التاجر ضمن المهلة: يدخل المبلغ مستحقه، وتبقى البضاعة لنا إذا وُجدت */
  payUnanswered(id: number): Promise<void> {
    return this.#db.asSystem(async (tx) => {
      const file = await lockFile(tx, eq(compensations.id, id));
      const { row, isFound } = file;
      if (isFound) {
        await keep(tx, null, file, NO_ANSWER);
      } else if (row.status === "approved" && row.payBy && row.payBy <= new Date()) {
        await addStep(tx, row, "accept", null, NO_ANSWER);
        await settleCase(tx, await payOut(tx, row, null), null, NO_ANSWER);
      }
    });
  }

  async #take(tx: Tx, actor: Actor, file: File, body: StepBody): Promise<CompensationRow> {
    const { row } = file;
    const { step, note } = body;
    switch (step) {
      case "revise":
        return revise(tx, actor, file, body);
      case "approve":
        return approve(tx, actor, file, note);
      case "reject":
        return reject(tx, actor, row, note);
      case "accept": {
        await addStep(tx, row, step, actor, note);
        const paid = await payOut(tx, row, actor);
        await settleCase(tx, paid, actor, note);
        return paid;
      }
      case "object":
        return object(tx, actor, file, note);
      case "keep":
        return keep(tx, actor, file, note);
      case "take_back":
        return this.#giveBack(tx, actor, row, note);
    }
  }

  /** البضاعة تعود للتاجر كأي راجع، والمبلغ يُخصم من مستحقه */
  async #giveBack(tx: Tx, actor: Actor, row: CompensationRow, note: string) {
    await addStep(tx, row, "take_back", actor, note);
    await takeBack(tx, row, actor);
    const lost = await lockById(tx, row.shipmentId);
    const found = await this.#operations.apply(tx, actor, lost, { operation: "recover" });
    if (found.direction === "forward") {
      await this.#operations.apply(tx, actor, found, {
        operation: "confirm_return",
        note,
        isAnswered: true,
      });
    }
    await closeFound(tx, actor, row, note);
    await settleCase(tx, row, actor, note);
    return row;
  }

  #audit(
    tx: Tx,
    meta: RequestMeta,
    actor: Actor,
    row: CompensationRow,
    action: AuditAction,
    note: string,
  ): Promise<void> {
    return writeAudit(tx, meta, {
      actor,
      action,
      entity: { id: row.id, label: row.merchantName },
      branchId: row.branchId,
      after: { amount: row.amount, note },
    });
  }
}

const NO_ANSWER = "لم يجب التاجر ضمن المهلة";
const notForThis = () => new AppError(409, "not_compensated", "هذه القضية لا تنتهي بتعويض تاجر");

async function lockById(tx: Tx, id: number): Promise<ShipmentRow> {
  const [row] = await elevated(tx, () =>
    tx.select().from(shipments).where(eq(shipments.id, id)).for(SHIPMENT_LOCK),
  );
  if (!row) throw notFound("الشحنة");
  return row;
}

/** الشحنة ثم مال التاجر ثم القضية ثم التعويض، كما في بقية الأقسام */
async function lockFile(tx: Tx, which: SQL, visible?: SQL) {
  const [seen] = await tx
    .select({
      id: compensations.id,
      caseId: compensations.caseId,
      shipmentId: compensations.shipmentId,
      merchantId: compensations.merchantId,
    })
    .from(compensations)
    .innerJoin(cases, eq(cases.id, compensations.caseId))
    .where(and(which, visible));
  if (!seen) throw notFound("التعويض");
  await lockById(tx, seen.shipmentId);
  await lockMerchantMoney(tx, seen.merchantId);
  await lockCase(tx, seen.caseId);
  const row = onlyRow(
    await elevated(tx, () =>
      tx.select().from(compensations).where(eq(compensations.id, seen.id)).for("update"),
    ),
  );
  return readFile(tx, row);
}

/** المبلغ من أساسه. ما زاد عليه يحتاج فاتورة أو سعر سوق أو اتفاقاً */
function assertFair({ status, codAmount, fee, declaredValue }: ShipmentRow, body: Body): void {
  const { reason, basis, amount } = body;
  if (isTotalLoss(reason) && status !== "lost") {
    throw new AppError(409, "not_lost", "أعلن فقدانها أو تلفها من صفحة الشحنة أولاً");
  }
  if (isFeeReason(reason) !== (basis === "fee")) {
    throw invalidField("basis", "الأجرة وحدها تُعاد عند التأخير أو الخطأ فيها");
  }
  const most = { collected: codAmount - (fee ?? 0), declared: declaredValue ?? 0, fee: fee ?? 0 };
  if (basis in most && amount > most[basis as keyof typeof most]) {
    throw invalidField("amount", "أكبر من أساسه. اختر الفاتورة أو سعر السوق إذا كان له دليل");
  }
}

/** لا يُعوّض مرتين عن بضاعة واحدة، ولا تُعاد أجرتها مرتين */
async function assertFirst(
  tx: Tx,
  shipmentId: number,
  { reason }: Pick<Body, "reason">,
): Promise<void> {
  const fee = isFeeReason(reason);
  const rows = await elevated(tx, () =>
    tx
      .select({ caseId: compensations.caseId, reason: compensations.reason })
      .from(compensations)
      .where(
        and(
          eq(compensations.shipmentId, shipmentId),
          notInArray(compensations.status, ["rejected", "taken_back"]),
        ),
      ),
  );
  const same = rows.find((row) => isFeeReason(row.reason) === fee);
  if (same) {
    throw new AppError(409, "already_compensated", `لها تعويض في القضية ${same.caseId}`);
  }
}

async function revise(tx: Tx, actor: Actor, file: File, { amount, note }: StepBody) {
  if (amount === undefined) throw invalidField("amount", "اكتب المبلغ");
  if (amount < file.row.paidAmount) {
    throw invalidField("amount", "دخل مستحق التاجر أكثر من هذا");
  }
  const needed = await neededFor(tx, { ...file.row, amount });
  const row = await saveCompensation(tx, file.row.id, {
    ...needed,
    amount,
    status: file.row.round > 0 ? "objected" : "proposed",
    proposedBy: actor.id,
    proposedByName: actor.fullName,
  });
  await addStep(tx, row, "revise", actor, note);
  await addEvent(tx, row.caseId, "compensation", actor, note);
  await sendToJudge(tx, await lockCase(tx, row.caseId), row, neededScope({ ...file, row }));
  return row;
}

async function approve(tx: Tx, actor: Actor, file: File, note: string) {
  // موافقتان على فرع واحد معاً تتجاوزان حده في الشهر
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtext('compensation_month'), ${file.row.branchId}::int)`,
  );
  const needed = await neededFor(tx, file.row);
  const row = { ...file.row, ...needed };
  if (!compensationStepsFor(actor, { ...file, row }).includes("approve")) {
    throw forbidden("زاد مجموع الفرع هذا الشهر، فيوافق عليه من فوقك");
  }
  await addStep(tx, row, "approve", actor, note);
  await addEvent(tx, row.caseId, "decided", actor, note);
  if (approvalsOf(file).length + 1 < row.neededPeople) {
    const saved = await saveCompensation(tx, row.id, needed);
    await sendToJudge(tx, await lockCase(tx, row.caseId), saved);
    return saved;
  }
  const { rules } = await workplaceOf(tx, row.branchId);
  const now = Date.now();
  const saved = await saveCompensation(tx, row.id, {
    ...needed,
    status: "approved",
    approvedAt: new Date(now),
    payBy: new Date(now + rules.compensationDays * 86_400_000),
    endedAt: null,
  });
  await saveCase(tx, row.caseId, { stage: "decided", dueAt: saved.payBy ?? new Date(now) });
  if (saved.amount !== saved.paidAmount) return saved;
  // رُد اعتراضه وبقي المبلغ الذي دُفع
  const paid = await payOut(tx, saved, actor);
  await settleCase(tx, paid, actor, note);
  return paid;
}

async function reject(tx: Tx, actor: Actor, before: CompensationRow, note: string) {
  await addStep(tx, before, "reject", actor, note);
  await addEvent(tx, before.caseId, "decided", actor, note);
  if (before.paidAmount > 0) {
    const row = await saveCompensation(tx, before.id, {
      status: "paid",
      amount: before.paidAmount,
    });
    await settleCase(tx, row, actor, note);
    return row;
  }
  await saveCase(tx, before.caseId, { stage: "decided" });
  return saveCompensation(tx, before.id, { status: "rejected", endedAt: new Date() });
}

/** ما اتفقنا عليه يُدفع فوراً، والخلاف على الزيادة وحدها. ينظر فيه غير من قرر */
async function object(tx: Tx, actor: Actor, file: File, note: string) {
  const { row } = file;
  if (row.status === "rejected") {
    await assertFirst(tx, row.shipmentId, row);
  }
  const paid = row.status === "approved" ? await payOut(tx, row, actor) : row;
  const saved = await saveCompensation(tx, row.id, {
    status: "objected",
    round: paid.round + 1,
    endedAt: null,
  });
  await addStep(tx, saved, "object", actor, note);
  await addEvent(tx, row.caseId, "compensation", actor, note);
  const about = await lockCase(tx, row.caseId);
  if (about.closedAt) {
    await saveCase(tx, about.id, {
      stage: "investigating",
      outcome: null,
      closedAt: null,
      closedBy: null,
    });
  }
  await sendToJudge(tx, about, saved, neededScope({ ...file, row: saved }));
  return saved;
}

/** احتفظ التاجر بالمبلغ، فالبضاعة لنا */
async function keep(tx: Tx, actor: Actor | null, { row }: File, note: string) {
  await addStep(tx, row, "keep", actor, note);
  const paid = await payOut(tx, row, actor);
  await closeFound(tx, actor, row, note);
  await settleCase(tx, paid, actor, note);
  return paid;
}

async function closeFound(tx: Tx, actor: Actor | null, row: CompensationRow, note: string) {
  const [found] = await elevated(tx, () =>
    tx.select({ id: cases.id }).from(cases).where(isFoundCase(row)),
  );
  if (found) {
    await closeCase(tx, await lockCase(tx, found.id), { outcome: "solved", actor, note });
  }
}
