/** تسجيل اتصال وما يحدث بعده، وطلب اتصال عاجل */
import {
  ASK_MERCHANT_AFTER,
  CALL_GAP_MINUTES,
  CALL_GAPS,
  CALLS,
  type CallBody,
  callResult,
  can,
  deadline,
  FINAL_STATUSES,
  mayAnswer,
  type Operation,
  rankOf,
  visitsProven,
  type Workplace,
} from "@dahab/shared";
import { and, eq } from "drizzle-orm";
import { type Db, elevated, type Tx } from "../../db/client.ts";
import { followUpCalls, followUps, shipments } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { AppError } from "../../lib/errors.ts";
import { workplaceOf } from "../../lib/workplace.ts";
import { openPartRefusal } from "../carriers/partial-refusal.ts";
import type { OperationsService } from "../shipments/operations.service.ts";
import { claimRequest, completeRequest } from "../shipments/requests.ts";
import { lockShipment, recordEvent, type ShipmentRow } from "../shipments/shipment-row.ts";
import {
  closeFollowUp,
  type FollowUpRow,
  heldBy,
  NOT_HELD,
  needFollowUp,
  openFollowUpOf,
  saveFollowUp,
  taskChanged,
} from "./follow-up-file.ts";

export class CallsService {
  readonly #db: Db;
  readonly #operations: OperationsService;

  constructor(db: Db, operations: OperationsService) {
    this.#db = db;
    this.#operations = operations;
  }

  record(
    actor: Actor,
    number: string,
    { requestId, expectedTaskId, expectedHeldUntil, ...call }: CallBody,
  ): Promise<void> {
    return this.#db.asActor(actor, async (tx) => {
      const claim = { id: requestId, operation: "call", number } as const;
      if (await claimRequest(tx, { actorId: actor.id }, claim)) return;
      const row = await lockShipment(tx, actor, number);
      const task = await openFollowUpOf(tx, row.id);
      // إعادة إرسال اتصال حُفظ سلفاً تنتهي عند claimRequest حتى لو أغلق المهمة.
      if (
        (expectedTaskId !== undefined || expectedHeldUntil !== undefined) &&
        (!task ||
          (expectedTaskId !== undefined && task.id !== expectedTaskId) ||
          task.party !== call.party ||
          !(await tx.$count(
            followUps,
            and(eq(followUps.id, task.id), heldBy(actor, expectedHeldUntil)),
          )))
      ) {
        throw taskChanged();
      }
      assertCanCall(actor, row, task);
      assertAnswers(call, task);
      await write(tx, actor, row, task, call);
      await this.#follow(tx, actor, row, task, call);
      await completeRequest(tx, requestId, row.id);
    });
  }

  /** المندوب واقف عند الزبون ويحتاج من يتصل الآن، أو يطلبه عنه من يعمل معه في الفرع */
  request(actor: Actor, number: string, note: string): Promise<void> {
    return this.#db.asActor(actor, async (tx) => {
      const row = await lockShipment(tx, actor, number);
      if (row.status !== "out_for_delivery" || row.returnDecidedAt) {
        throw new AppError(409, "wrong_status", "الشحنة ليست مع مندوب ليوصلها");
      }
      if (row.holderUserId !== actor.id && !can(actor, "couriers.witness")) {
        throw new AppError(403, "not_holder", "الشحنة ليست بعهدتك");
      }
      await needFollowUp(tx, row, "courier_waiting", note);
    });
  }

  async #follow(
    tx: Tx,
    actor: Actor,
    row: ShipmentRow,
    task: FollowUpRow | null,
    call: Omit<CallBody, "requestId">,
  ): Promise<void> {
    const apply = (operation: Operation, postponedTo?: string) =>
      this.#operations.apply(tx, actor, row, {
        operation,
        postponedTo,
        isAnswered: true,
        note: call.note ?? callResult(call.result).label,
      });
    switch (callResult(call.result).next) {
      case "date":
        await apply("set_date", call.postponedTo ?? undefined);
        return;
      case "return":
        await apply("confirm_return");
        return;
      case "case":
        await openPartRefusal(tx, actor, row, { cash: call.cash ?? 0, note: call.note ?? "" });
        return;
      case "done":
        await closeFollowUp(tx, row.id, "address", actor.id);
        return;
      case "other_party":
        if (call.phone) await saveSecondPhone(tx, row, call.phone);
        if (task) await passToOther(tx, task, call);
        return;
      case "again":
        if (task) await callAgain(tx, actor, row, task, call);
        return;
    }
  }
}

/** ما زالت في طريقها إلى الزبون */
export const isFollowable = (row: ShipmentRow): boolean =>
  !FINAL_STATUSES.includes(row.status) && row.direction === "forward" && !row.returnDecidedAt;

function assertCanCall(actor: Actor, row: ShipmentRow, task: FollowUpRow | null): void {
  if (!isFollowable(row)) {
    throw new AppError(409, "nothing_to_follow", "انتهت متابعة هذه الشحنة");
  }
  const isTaken = task?.heldUntil && task.heldUntil > new Date() && task.holderId !== actor.id;
  if (isTaken) throw new AppError(409, "taken", `يتابعها الآن ${task.holderName}`);
}

/** مبلغ أقل ينتظر جواب التاجر: لا يضيع بموعد ولا براجع */
function assertAnswers(
  { result, party }: Pick<CallBody, "result" | "party">,
  task: FollowUpRow | null,
): void {
  if (mayAnswer(result, party, task?.kind ?? null)) return;
  throw new AppError(
    409,
    "wrong_answer",
    task?.kind === "carrier_partial"
      ? "سلّمت الشركة قسماً منها. سجّل جواب التاجر من «المتابعة»: رفض المبلغ، أو لم يرد"
      : "لا مبلغ أقل ينتظر جواب التاجر في هذه الشحنة",
  );
}

async function write(
  tx: Tx,
  actor: Actor,
  row: ShipmentRow,
  task: FollowUpRow | null,
  { party, result, postponedTo, note }: Omit<CallBody, "requestId">,
): Promise<void> {
  await elevated(tx, () =>
    tx.insert(followUpCalls).values({
      followUpId: task?.id ?? null,
      shipmentId: row.id,
      branchId: row.currentBranchId,
      party,
      result,
      date: postponedTo,
      note,
      actorId: actor.id,
      actorName: actor.fullName,
    }),
  );
  await recordEvent(tx, row, {
    type: "call",
    actorId: actor.id,
    actorName: actor.fullName,
    branchId: actor.branchId ?? row.currentBranchId,
    note,
    details: { party, result, ...(postponedTo && { date: postponedTo }) },
  });
}

const saveSecondPhone = (tx: Tx, row: ShipmentRow, phone: string) =>
  tx.update(shipments).set({ recipientPhone2: phone }).where(eq(shipments.id, row.id));

/** ما قاله أحدهما يُسأل عنه الآخر الآن، ومن يعمل عليها يكملها */
const passToOther = (tx: Tx, task: FollowUpRow, { party }: Pick<CallBody, "party">) =>
  saveFollowUp(tx, task.id, {
    party: party === "customer" ? "merchant" : "customer",
    merchantDecides: party === "customer",
    nextAt: new Date(),
  });

/** لم يرد: متى نعيد، وبمن */
async function callAgain(
  tx: Tx,
  actor: Actor,
  row: ShipmentRow,
  task: FollowUpRow,
  { party }: Pick<CallBody, "party">,
): Promise<void> {
  const place = await workplaceOf(tx, row.currentBranchId);
  const now = new Date();
  const after = (minutes: number, from = now) =>
    deadline(from, { clock: "work", minutes }, { calendar: place.calendar, hours: place.rules });
  if (party === "merchant") {
    await saveFollowUp(tx, task.id, {
      ...NOT_HELD,
      party: task.merchantDecides ? "merchant" : "customer",
      nextAt: after(task.merchantDecides ? CALL_GAP_MINUTES : (CALL_GAPS[1] ?? CALL_GAP_MINUTES)),
    });
    return;
  }
  const last = task.unansweredAt;
  if (last && now.getTime() - last.getTime() < CALL_GAP_MINUTES * 60_000) {
    await saveFollowUp(tx, task.id, { ...NOT_HELD, nextAt: after(CALL_GAP_MINUTES, last) });
    return;
  }
  const unanswered = task.unanswered + 1;
  if (unanswered >= CALLS && !visitsProven(row, place.rules)) {
    // الزيارة القادمة تفتح مهمة جديدة إذا فشلت
    await closeFollowUp(tx, row.id, "unreached", actor.id);
    return;
  }
  await saveFollowUp(tx, task.id, {
    ...NOT_HELD,
    ...nextTry(row, task, unanswered, place),
    unanswered,
    unansweredAt: now,
    nextAt:
      unanswered === ASK_MERCHANT_AFTER
        ? now
        : after(CALL_GAPS[unanswered - 1] ?? CALL_GAP_MINUTES),
  });
}

function nextTry(row: ShipmentRow, task: FollowUpRow, unanswered: number, { rules }: Workplace) {
  const waitsForReturn = visitsProven(row, rules);
  const wasUrgent = task.kind === "courier_waiting";
  const kind = waitsForReturn ? "confirm_return" : wasUrgent ? "no_answer" : task.kind;
  return {
    kind,
    rank: rankOf({ kind, attempts: row.attempts, unanswered }),
    party: unanswered >= ASK_MERCHANT_AFTER ? "merchant" : "customer",
    merchantDecides: unanswered >= CALLS,
  } as const;
}
