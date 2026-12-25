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
import { and, eq, type SQL } from "drizzle-orm";
import type { z } from "zod";
import { type Db, elevated, onlyRow, type Tx } from "../../db/client.ts";
import { cases, compensations, shipments } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { AppError, forbidden, invalidField, notFound } from "../../lib/errors.ts";
import { caseClosed, lockCase } from "../cases/case-file.ts";
import { casesInScope } from "../cases/case-rules.ts";
import { lockMerchantMoney } from "../payouts/dues.ts";
import type { OperationsService } from "../shipments/operations.service.ts";
import { SHIPMENT_LOCK, type ShipmentRow } from "../shipments/shipment-row.ts";
import {
  addStep,
  assertFirst,
  payOut,
  propose,
  readFile,
  settleCase,
  takeBack,
} from "./compensation-file.ts";
import { type CompensationRow, compensationStepsFor, type File } from "./compensation-rules.ts";
import { approve, closeFound, keep, object, reject, revise } from "./compensation-verdicts.ts";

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
