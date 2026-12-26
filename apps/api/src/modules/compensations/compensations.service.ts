/** خطوات التعويض: يُقترح، ويوافق عليه غير من اقترحه، ثم يقبله التاجر أو يعترض، ثم يدخل مستحقه */
import {
  type AuditAction,
  COMPENSATION_STEPS,
  type CompensationStep,
  type compensationBody,
  type compensationStepBody,
  isTotalLoss,
  type ownCompensationAnswerBody,
  problemOf,
} from "@dahab/shared";
import { and, eq, type SQL } from "drizzle-orm";
import type { z } from "zod";
import { type Db, elevated, onlyRow, type Tx } from "../../db/client.ts";
import { cases, compensations, shipments } from "../../db/schema/index.ts";
import { type Actor, type RequestMeta, signerOf } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { AppError, forbidden, invalidField, notFound } from "../../lib/errors.ts";
import type { Member } from "../../lib/member.ts";
import { caseClosed, lockCase } from "../cases/case-file.ts";
import { casesInScope } from "../cases/case-rules.ts";
import { stillCan } from "../merchant-team/places.ts";
import { lockMerchantMoney } from "../payouts/dues.ts";
import type { OperationsService } from "../shipments/operations.service.ts";
import { type Author, SHIPMENT_LOCK, type ShipmentRow } from "../shipments/shipment-row.ts";
import { addStep, assertFirst, propose, readFile, settleCase } from "./compensation-file.ts";
import { payOut, takeBack } from "./compensation-money.ts";
import {
  assertBasis,
  type CompensationRow,
  compensationStepsFor,
  type File,
  type MerchantAnswer,
  merchantAnswers,
} from "./compensation-rules.ts";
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
      if (isTotalLoss(body.reason) && shipment.status !== "lost") {
        throw new AppError(409, "not_lost", "أعلن فقدانها أو تلفها من صفحة الشحنة أولاً");
      }
      assertBasis(shipment, body);
      await assertFirst(tx, shipment.id, body);
      const row = await propose(tx, about, shipment, {
        ...body,
        involvesManager: about.isPrivate,
        actor,
      });
      await this.#audit(tx, meta, { actor }, row, "compensation.proposed", body.note);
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
      await this.#audit(tx, meta, { actor }, row, AUDITED[body.step], body.note);
    });
  }

  /** جواب التاجر من تطبيقه */
  answer(
    member: Member,
    id: number,
    { answer, note }: z.output<typeof ownCompensationAnswerBody>,
    meta: RequestMeta,
  ): Promise<void> {
    return this.#db.asMember(member, async (tx) => {
      const file = await lockFile(tx, eq(compensations.id, id));
      // ربما أُغلقت عنه الصلاحية وجوابه في الطريق
      if (!(await stillCan(tx, member.id, "money.use"))) throw forbidden("ليست لديك صلاحية");
      if (sentBefore(file, member, answer)) return;
      if (!merchantAnswers(file).includes(answer)) {
        throw new AppError(409, "already_answered", "تغيّر هذا التعويض أو انتهت مدة الرد عليه");
      }
      if (answer === "object" && note === null) {
        throw invalidField("note", "اكتب سبب اعتراضك");
      }
      const said = note ?? COMPENSATION_STEPS[answer];
      const row = await elevated(tx, () => this.#answer(tx, { member }, file, answer, said));
      await this.#audit(tx, meta, { member }, row, AUDITED[answer], said);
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
        return revise(tx, actor, file, await lockById(tx, row.shipmentId), body);
      case "approve":
        return approve(tx, actor, file, note);
      case "reject":
        return reject(tx, actor, row, note);
      default:
        return this.#answer(tx, { actor }, file, step, note);
    }
  }

  /** جواب التاجر: كتبه بنفسه، أو نقله موظف من مكالمته */
  async #answer(
    tx: Tx,
    author: Author,
    file: File,
    answer: MerchantAnswer,
    note: string,
  ): Promise<CompensationRow> {
    const { row } = file;
    const signer = "actor" in author ? author.actor : signerOf(author.member);
    switch (answer) {
      case "accept": {
        await addStep(tx, row, answer, signer, note);
        const paid = await payOut(tx, row, signer);
        await settleCase(tx, paid, signer, note);
        return paid;
      }
      case "object":
        return object(tx, signer, file, note);
      case "keep":
        return keep(tx, signer, file, note);
      case "take_back":
        await addStep(tx, row, answer, signer, note);
        await takeBack(tx, row, signer);
        await this.#giveBack(tx, author, await lockById(tx, row.shipmentId), note);
        await closeFound(tx, signer, row, note);
        await settleCase(tx, row, signer, note);
        return row;
    }
  }

  /** البضاعة تعود للتاجر كأي راجع */
  async #giveBack(tx: Tx, author: Author, lost: ShipmentRow, note: string): Promise<void> {
    if ("member" in author) {
      return this.#operations.returnFoundTo(tx, author.member, lost, note);
    }
    const { actor } = author;
    const found = await this.#operations.apply(tx, actor, lost, { operation: "recover" });
    if (found.direction === "return") return;
    await this.#operations.apply(tx, actor, found, {
      operation: "confirm_return",
      note,
      isAnswered: true,
    });
  }

  #audit(
    tx: Tx,
    meta: RequestMeta,
    author: Author,
    row: CompensationRow,
    action: AuditAction,
    note: string,
  ): Promise<void> {
    return writeAudit(tx, meta, {
      ...("actor" in author
        ? { actor: author.actor }
        : { actor: null, member: author.member, merchantId: row.merchantId }),
      action,
      entity: { id: row.id, label: row.merchantName },
      branchId: row.branchId,
      after: { amount: row.amount, note },
    });
  }
}

/** ضغط الزر مرتين، ووصل الثاني بعد أن نُفذ الأول */
const sentBefore = ({ history }: File, member: Member, answer: MerchantAnswer): boolean => {
  const last = history.at(-1);
  return last?.memberId === member.id && last.step === answer;
};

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
    // القضية لا يراها التاجر، وقاعدته على التعويض نفسه
    .leftJoin(cases, eq(cases.id, compensations.caseId))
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
