/** طلب التغيير وتنفيذه، وجواب من بيده الشحنة */
import {
  CHANGE_TROUBLES,
  type ChangeAnswerBody,
  type ChangeBody,
  type ChangeDecisionBody,
  type ChangeTrouble,
  changeTrouble,
  changeVerdict,
  troublesAt,
} from "@dahab/shared";
import { eq } from "drizzle-orm";
import { type Db, elevated, type Tx } from "../../db/client.ts";
import { shipmentChanges, shipments } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { AppError, forbidden, invalidField, notFound } from "../../lib/errors.ts";
import { openCasesOf, openShipmentCase } from "../cases/shipment-cases.ts";
import type { OperationsService } from "../shipments/operations.service.ts";
import { waitForOrder } from "../shipments/order-parcels.ts";
import {
  hasResult,
  lockShipment,
  recordEvent,
  type ShipmentRow,
} from "../shipments/shipment-row.ts";
import { currentValue, situationOf } from "./change-facts.ts";
import {
  type ChangeRow,
  changeText,
  isField,
  openChangesOf,
  saveChange,
  tellDecision,
  tellSupport,
} from "./change-file.ts";
import { mayAnswer } from "./change-rules.ts";
import { type ChangeWriter, stateAfter, type Wanted } from "./change-writer.ts";

export class ChangesService {
  readonly #db: Db;
  readonly #operations: OperationsService;
  readonly #writer: ChangeWriter;

  constructor(db: Db, operations: OperationsService, writer: ChangeWriter) {
    this.#db = db;
    this.#operations = operations;
    this.#writer = writer;
  }

  /** يُنفذ الآن، وينتظر أن يؤكده من بيده الشحنة */
  ask(actor: Actor, number: string, body: ChangeBody): Promise<void> {
    return this.#db.asActor(actor, async (tx) => {
      await waitForOrder(tx, number);
      const row = await lockShipment(tx, actor, number);
      if (await wasAsked(tx, { askedBy: actor.id }, row, body)) return;
      const before = currentValue(body.kind, row);
      await assertAllowed(tx, row, body, before);
      const after = await this.#writer.apply(tx, { actor }, row, body);
      await this.#writer.record(tx, { actor }, row, { ...body, before }, after);
    });
  }

  /** ما طلبه التاجر من تطبيقه ولا يُنفذ بطلبه وحده */
  decide(actor: Actor, id: number, { accept, note }: ChangeDecisionBody): Promise<void> {
    return this.#db.asActor(actor, async (tx) => {
      const { row, change } = await lockChange(tx, actor, id);
      const { kind, asker, after: value } = change;
      if (change.status !== "asked" || kind === "amount") {
        throw new AppError(409, "already_answered", "لا ينتظر هذا التغيير قراراً");
      }
      const decision = {
        decidedAt: new Date(),
        decidedBy: actor.id,
        decidedByName: actor.fullName,
        decisionNote: note,
      };
      if (accept) {
        const wanted = { kind, asker, value, reason: note };
        const before = currentValue(kind, row);
        await assertAllowed(tx, row, wanted, before);
        const after = await this.#writer.apply(tx, { actor }, row, wanted);
        // تنفيذه يغلق ما قبله من نوعه، ومنه هذا الصف نفسه، فتُكتب حاله بعده
        await saveChange(tx, id, { ...decision, ...(await stateAfter(tx, after)), before });
      } else {
        await saveChange(tx, id, { ...decision, status: "refused", dueAt: null });
      }
      await tellDecision(tx, change, { actor, note, accept });
    });
  }

  answer(actor: Actor, id: number, { trouble, note }: ChangeAnswerBody): Promise<void> {
    return this.#db.asActor(actor, async (tx) => {
      const { row, change } = await lockChange(tx, actor, id);
      const way = mayAnswer(actor, row, change);
      if (!way) throw forbidden("يجيب من بيده الشحنة، أو المتابعة بعد أن تتصل به");
      if (way === "call" && !note) throw invalidField("note", "اكتب ما قاله في المكالمة");
      if (trouble && !troublesAt(change.place).includes(trouble)) {
        throw invalidField("trouble", "هذا السبب ليس لمن بيده الشحنة الآن");
      }
      await saveChange(tx, id, {
        status: trouble ? AFTER[changeTrouble(trouble).next] : "seen",
        dueAt: null,
        trouble,
        answerNote: note,
        answeredAt: new Date(),
        answeredBy: actor.id,
        answeredByName: actor.fullName,
      });
      const said = trouble ? `تعذر، ${CHANGE_TROUBLES[trouble].label}` : "شاهد التغيير";
      await recordEvent(tx, row, {
        type: "change_answer",
        actorId: actor.id,
        actorName: actor.fullName,
        branchId: actor.branchId ?? row.currentBranchId,
        note: [`${said}. ${changeText(change)}`, note].filter(Boolean).join(". "),
      });
      if (trouble) await this.#handle(tx, actor, row, change, trouble);
    });
  }

  async #handle(
    tx: Tx,
    actor: Actor,
    row: ShipmentRow,
    change: ChangeRow,
    trouble: ChangeTrouble,
  ): Promise<void> {
    const { label, next } = changeTrouble(trouble);
    if (next === "keep_old") {
      if (isField(change.kind)) {
        const old = { kind: change.kind, value: change.before, note: label };
        await this.#writer.write(tx, { actor }, row, old);
      }
      return;
    }
    if (next === "case") {
      if ((await openCasesOf(tx, row.id, ["damaged"])).length > 0) return;
      await openShipmentCase(tx, row, { kind: "damaged", actor, note: label });
      return;
    }
    const holderId = row.holderUserId ?? undefined;
    // تتوقف زيارتها اليوم ولا تُحسب محاولة
    if (change.place === "courier" && !hasResult(row)) {
      const stop = { operation: "not_reached", note: label } as const;
      row = await this.#operations.apply(tx, actor, row, stop, holderId);
    }
    if (next === "search") {
      if ((await openCasesOf(tx, row.id, ["missing"])).length > 0) return;
      const missing = { operation: "report_missing", note: label } as const;
      await this.#operations.apply(tx, actor, row, missing, holderId);
      return;
    }
    await tellSupport(tx, row, change, { why: `تعذر التغيير، ${label}`, actor });
  }
}

/** ما نبحث عنها يبقى تغييرها لمن يجدها */
const AFTER = { keep_old: "kept_old", ask: "stuck", case: "stuck", search: "waiting" } as const;

/** وصل الطلب نفسه قبلها، من الشخص نفسه */
export async function wasAsked(
  tx: Tx,
  by: { askedBy: string } | { askedByMember: number },
  row: ShipmentRow,
  { requestId, kind }: Pick<ChangeBody, "requestId" | "kind">,
): Promise<boolean> {
  const [before] = await elevated(tx, () =>
    tx.select().from(shipmentChanges).where(eq(shipmentChanges.requestId, requestId)),
  );
  if (!before) return false;
  const isSame =
    "askedBy" in by ? before.askedBy === by.askedBy : before.askedByMember === by.askedByMember;
  if (!isSame || before.shipmentId !== row.id || before.kind !== kind) {
    throw new AppError(409, "request_reused", "رقم العملية مستعمل لعملية أخرى");
  }
  return true;
}

async function assertAllowed(
  tx: Tx,
  row: ShipmentRow,
  { kind, value, reason }: Wanted,
  current: string | null,
): Promise<void> {
  const { facts } = await situationOf(tx, row);
  const { allow, why } = changeVerdict(kind, facts);
  if (allow === "no") throw new AppError(409, "change_not_allowed", why);
  if (allow === "decision" && !reason) throw invalidField("reason", `${why}. اكتب ما تأكدت منه`);
  if (kind === "cancel" && !reason) throw invalidField("reason", "اكتب سبب الإلغاء");
  assertNew(value, current);
}
export function assertNew(value: string | null, current: string | null): void {
  if (value !== null && value === current) throw invalidField("value", "هذه قيمتها الآن");
}

/** الشحنة أولاً ثم تغييرها، كما في كل مكان */
async function lockChange(tx: Tx, actor: Actor, id: number) {
  const [found] = await tx
    .select({ number: shipments.number })
    .from(shipmentChanges)
    .innerJoin(shipments, eq(shipments.id, shipmentChanges.shipmentId))
    .where(eq(shipmentChanges.id, id));
  if (!found) throw notFound("طلب التغيير");
  await waitForOrder(tx, found.number);
  const row = await lockShipment(tx, actor, found.number);
  const change = (await openChangesOf(tx, row.id)).find((open) => open.id === id);
  if (!change) throw new AppError(409, "already_answered", "أُجيب عن هذا التغيير أو استُبدل");
  return { row, change };
}
