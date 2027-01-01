/** تنفيذ العمليات على الشحنة، من أي تطبيق أو قسم جاءت */
import {
  OPERATIONS,
  type Operation,
  type operationBody,
  REFUSAL_LABELS,
  refusal,
} from "@dahab/shared";
import { and, eq } from "drizzle-orm";
import type { z } from "zod";
import type { Db, Tx } from "../../db/client.ts";
import { shipments, users } from "../../db/schema/index.ts";
import type { Actor, Signer } from "../../lib/actor.ts";
import { AppError, forbidden, invalidField, notFound } from "../../lib/errors.ts";
import type { Events } from "../../lib/events.ts";
import { holdersOf } from "../../lib/roles.ts";
import { workplaceOf } from "../../lib/workplace.ts";
import type { AmountRow } from "../amounts/amount-file.ts";
import { isPromised } from "../amounts/amount-file.ts";
import { agreedBack, comesBackOf } from "../amounts/comes-back.ts";
import { holdCourier, isAtWork } from "../courier-days/duty.ts";
import { teamOf } from "../courier-days/main-courier.ts";
import { forgetPlace, recordPlace } from "../delivery-proof/delivery-place.ts";
import {
  assertCodeMissing,
  assertProven,
  type DoorProof,
  proofText,
} from "../delivery-proof/proof.ts";
import { assertMayReceive } from "../handovers/high-value.ts";
import { hasUncountedFee } from "../money/fee-paid.ts";
import { NO_REASON, reasonOf } from "../reasons/reason-of.ts";
import { tripFor } from "../trips/trip-rules.ts";
import { carrierDetails, dateDetails, detailsOf } from "./operation-details.ts";
import {
  type Carrier,
  type CarrierSaid,
  type DateStep,
  FOUND,
  LOST,
  NOT_ENTERED,
  newDate,
  type OperationInput,
  patchFor,
  patchSaid,
  RETURNING,
  returnDecided,
  type Step,
  takenBy,
} from "./operation-effects.ts";
import { assertInput, feePaidWith } from "./operation-input.ts";
import { operatorOf } from "./operator.ts";
import { leaveOrderFee, takeOrderFee, waitForOrder } from "./order-parcels.ts";
import { rejoin, splitOff } from "./parts.ts";
import { claimRequest, completeRequest } from "./requests.ts";
import {
  type AnyAuthor,
  type Author,
  lockShipment,
  type OutsideAuthor,
  recordEvent,
  type ShipmentPatch,
  type ShipmentRow,
  type SystemAuthor,
  signedBy,
} from "./shipment-row.ts";

const DELIVERS: readonly Operation[] = ["deliver", "force_deliver"];
/** تنتهي بها بلا تسليم */
const ENDS: readonly Operation[] = ["cancel", "declare_lost", "return_to_merchant"];
const UNDOES_DELIVERY: readonly Operation[] = ["correct_delivery", "cancel_delivery"];
const CLEARS_CASH: readonly Operation[] = [...UNDOES_DELIVERY, "take_back"];
const UNDELIVERED: readonly Operation[] = ["not_reached", "fail_attempt"];
const NEEDS_PLACE: readonly Operation[] = ["postpone", "set_date", "confirm_return"];

const resultOf = ({ number, status, direction, holderName }: ShipmentRow) => ({
  number,
  status,
  direction,
  holderName,
});

/** مكان التسليم لا يعرفه إلا هاتف المندوب. من اللوحة لا يثبت شيء */
async function placeProof(tx: Tx, { actor, input }: Step, row: ShipmentRow, door: DoorProof) {
  const { offline, lat, lng } = input;
  if (!offline) return null;
  const place = lat === undefined || lng === undefined ? null : { lat, lng };
  return recordPlace(tx, actor.id, row, { place, at: offline.happenedAt, door });
}

/** ما اختير من قائمة الإدارة. المؤجلة قد لا يُسأل عن سببها */
const reasonFor = (tx: Tx, { operation, reason, reasonId }: OperationInput) =>
  operation === "fail_attempt"
    ? reasonOf(tx, "failure", reason ?? null, reasonId)
    : reasonOf(tx, "postpone", null, operation === "postpone" ? reasonId : undefined);

/** أجرة الطلب على أول ما يستلمه الزبون من طروده، ولا تبقى على ما انتهى بلا تسليم */
async function withOrderFee(tx: Tx, row: ShipmentRow, operation: Operation) {
  if (DELIVERS.includes(operation)) return takeOrderFee(tx, row, new Date());
  return ENDS.includes(operation) ? leaveOrderFee(tx, row, new Date()) : row;
}

/** مندوب يعمل في هذا الفرع الآن */
export async function courierAt(tx: Tx, id: string, branchId: number, field = "courierId") {
  // نقله إلى فرع آخر ينتظر حتى تصير الشحنة بعهدته، ثم يُرفض
  await holdCourier(tx, id);
  const [courier] = await tx
    .select({ id: users.id, fullName: users.fullName })
    .from(users)
    .where(
      and(
        eq(users.id, id),
        eq(users.branchId, branchId),
        users.isActive,
        holdersOf("shipments.carry"),
      ),
    );
  if (!courier) throw invalidField(field, "اختر مندوباً يعمل في هذا الفرع");
  return courier;
}

/** من عدّها مع مندوب الشركة. null إذا أكد نظامها وحده */
type CountedBy = Pick<Signer, "id" | "fullName"> | null;

interface OutsideHappening {
  type: Operation;
  at: Date;
  note: string;
  details?: Record<string, unknown> | null;
}

export class OperationsService {
  readonly #db: Db;
  readonly #events: Pick<Events, "shipment">;

  constructor(db: Db, events: Pick<Events, "shipment">) {
    this.#db = db;
    this.#events = events;
  }

  /** عملية واحدة طُلبت على شحنة، في معاملة وحدها */
  perform(actor: Actor, number: string, request: z.output<typeof operationBody>) {
    return this.#db.asActor(actor, (tx) => this.performIn(tx, actor, number, request));
  }

  /** العملية نفسها داخل معاملة من يطلبها. رقم الطلب يمنع تكرارها */
  async performIn(
    tx: Tx,
    actor: Actor,
    number: string,
    { requestId, courierId, ...input }: z.output<typeof operationBody>,
  ) {
    const { operation } = input;
    if (await claimRequest(tx, { actorId: actor.id }, { id: requestId, operation, number })) {
      return resultOf(await lockShipment(tx, actor, number));
    }
    // يأخذ الأجرة من طرد آخر، ومن يعدّل ذاك يعود إلى هذا
    if (DELIVERS.includes(operation)) await waitForOrder(tx, number);
    const row = await lockShipment(tx, actor, number);
    const after = await this.apply(tx, actor, row, input, courierId);
    await completeRequest(tx, requestId, row.id);
    return resultOf(after);
  }

  /** يُسأل عنها قبل أن تُنفذ، فيُرفض كما يُرفض تنفيذها */
  async assertAllowed(
    tx: Tx,
    actor: Actor,
    row: ShipmentRow,
    operation: Operation,
    courierId?: string,
  ): Promise<void> {
    const operator = await operatorOf(tx, actor);
    // من يعطيها مندوباً غيره: موظف المخزن، أو مندوبه الرئيسي
    const isGiven = operation === "hand_over" && courierId !== undefined && courierId !== actor.id;
    const team = isGiven ? (await teamOf(tx, actor.id)).map(({ id }) => id) : [];
    const refused = refusal(operation, { ...operator, team }, row, courierId);
    if (!refused) {
      // نقدها عليه، فلا يرفعه عن نفسه من جمع دورُه التوصيل وحلّ المشاكل
      if (CLEARS_CASH.includes(operation) && row.courierId === actor.id) {
        throw forbidden("سلّمتها أنت، فيصححها موظف غيرك");
      }
      return;
    }
    throw new AppError(refused === "not_your_role" ? 403 : 409, refused, REFUSAL_LABELS[refused]);
  }

  /** داخل معاملة قسم آخر، والشحنة مقفلة. الرفض خطأ AppError قبل أي تغيير */
  async apply(
    tx: Tx,
    actor: Actor,
    given: ShipmentRow,
    input: OperationInput,
    courierId?: string,
  ): Promise<ShipmentRow> {
    const { operation } = input;
    const row = await withOrderFee(tx, given, operation);
    const trip = await tripFor(tx, row, input);
    const carrierId = operation === "load_transfer" ? trip?.driverId : courierId;
    await this.assertAllowed(tx, actor, row, operation, carrierId);
    if (operation === "warehouse_in" && row.status === "new") {
      await assertMayReceive(tx, actor, row);
    }
    const agreed = DELIVERS.includes(operation)
      ? await agreedBack(tx, row.id, input.offline?.heardAt ?? input.offline?.knownAt)
      : null;
    const door = operation === "deliver" ? await assertProven(tx, row) : null;
    const step: Step = {
      actor,
      courier: await this.#courierFor(tx, actor, row, input, carrierId),
      input,
      reason: await reasonFor(tx, input),
      now: new Date(),
      trip,
      place: NEEDS_PLACE.includes(operation) ? await workplaceOf(tx, row.currentBranchId) : null,
      isOffHours: operation === "deliver" && !(await isAtWork(tx, actor.id)),
      proof: door && proofText(door),
      back: agreed && comesBackOf(agreed),
      isPromised:
        UNDELIVERED.includes(operation) && (await isPromised(tx, row, input.offline?.knownAt)),
      feePaid: { now: feePaidWith(row, input), before: await hasUncountedFee(tx, row) },
    };
    assertInput(row, step);
    if (input.reason === "no_code") await assertCodeMissing(tx, row);
    const after = await this.#save(tx, row, patchFor(row, step), step.now);
    await recordEvent(tx, after, {
      at: step.now,
      type: operation,
      actorId: actor.id,
      actorName: actor.fullName,
      branchId: actor.branchId ?? after.currentBranchId,
      stationId: actor.stationId,
      reason: input.reason ?? null,
      note: input.note ?? null,
      lat: input.lat ?? null,
      lng: input.lng ?? null,
      details: detailsOf(row, after, step),
    });
    const happening = { at: step.now, actor, before: row };
    const splitting = { at: step.now, signed: signedBy({ actor }, row), before: row };
    if (agreed) await splitOff(tx, splitting, agreed);
    if (UNDOES_DELIVERY.includes(operation)) {
      await rejoin(tx, splitting);
      await forgetPlace(tx, row.id);
    }
    await this.#events.shipment(tx, {
      ...happening,
      type: operation,
      note: input.note ?? null,
      knownAt: input.offline?.knownAt,
      proof: door && (await placeProof(tx, step, row, door)),
      feePaid: step.feePaid.now,
      after,
    });
    return after;
  }

  /** موعد اختاره التاجر من تطبيقه أو الزبون من صفحته، أو حان بلا أن يطلبه أحد. من يناديها فحص حقه فيه، وأقفل الشحنة */
  async setDateFor(
    tx: Tx,
    author: OutsideAuthor | SystemAuthor,
    row: ShipmentRow,
    { postponedTo, note }: { postponedTo: string; note: string },
  ): Promise<ShipmentRow> {
    const step: DateStep = {
      input: { operation: "set_date", postponedTo, note },
      now: new Date(),
      place: await workplaceOf(tx, row.currentBranchId),
    };
    assertInput(row, step);
    const after = await this.#save(tx, row, newDate(row, step), step.now);
    await this.#recordFor(tx, author, row, after, {
      ...{ type: "set_date", at: step.now, note },
      details: dateDetails(row, after),
    });
    return after;
  }

  /** راجع تأكد بلا موظف، بعد آخر زيارة. من يناديها فحص أنه ثبت، وأقفل الشحنة */
  async confirmReturnFor(
    tx: Tx,
    author: SystemAuthor,
    row: ShipmentRow,
    note: string,
  ): Promise<void> {
    const at = new Date();
    const after = await this.#save(tx, row, returnDecided(row, at), at);
    await this.#recordFor(tx, author, row, after, { type: "confirm_return", at, note });
  }

  /** من يناديها فحص أنه أدخلها ولم يلمسها أحد بعده، وأقفل الشحنة. رقم وصلها يبقى مكتوباً في خط سيرها */
  async takeEntryBack(tx: Tx, actor: Actor, given: ShipmentRow): Promise<void> {
    const at = new Date();
    const row = await withOrderFee(tx, given, "cancel");
    const after = await this.#save(tx, row, NOT_ENTERED, at);
    const receipt = row.reference === null ? "" : `. كان رقم وصلها ${row.reference}`;
    const note = `أُدخلت خطأ، فتراجع عنها من أدخلها${receipt}`;
    await this.#recordFor(tx, { actor }, row, after, { type: "cancel", at, note });
  }

  /** وُجدت بعد تعويضها واختار التاجر أن يسترجعها. من يناديها فحص حقه، وأقفل الشحنة */
  async returnFoundTo(tx: Tx, author: Author, row: ShipmentRow, note: string): Promise<void> {
    const at = new Date();
    const found = await this.#save(tx, row, FOUND, at);
    await this.#recordFor(tx, author, row, found, { type: "recover", at, note });
    if (found.direction === "return") return;
    const returning = await this.#save(tx, found, RETURNING, at);
    await this.#recordFor(tx, author, found, returning, { type: "confirm_return", at, note });
  }

  /**
   * أرجع الزبون قطعة بعد تسليمها، وهي الآن في مخزن الفرع. من يناديها أقفل الشحنة وفحص حقه وأعاد الثمن.
   * يوم تسليمها لا يتغير، فلا تُحسب في تقارير اليوم.
   */
  async takePieceBack(
    tx: Tx,
    actor: Actor,
    row: ShipmentRow,
    agreed: AmountRow,
    note: string,
  ): Promise<void> {
    const at = new Date();
    const patch: ShipmentPatch = {
      status: "partially_delivered",
      codAmount: agreed.after,
      statusChangedAt: row.statusChangedAt,
    };
    const after = await this.#save(tx, row, patch, at);
    const signed = signedBy({ actor }, row);
    await recordEvent(tx, after, {
      ...{ ...signed, at, type: "take_back", note, stationId: actor.stationId },
      details: { back: comesBackOf(agreed) },
    });
    await splitOff(tx, { at, signed, before: row }, agreed, {
      ...{ ...FOUND, stationId: actor.stationId, returnDecidedAt: null },
    });
    await this.#events.shipment(tx, { type: "take_back", at, actor, note, before: row, after });
  }

  /** أكدت شركة التوصيل أنها استلمتها. من يناديها أقفل الشحنة وفحص أنها في قائمتها */
  async giveToCarrier(
    tx: Tx,
    actor: Actor | null,
    row: ShipmentRow,
    carrier: Carrier,
  ): Promise<ShipmentRow> {
    const isReady = OPERATIONS.give_to_carrier.from.includes(row.status);
    if (!isReady || row.direction !== "forward") {
      throw new AppError(409, "wrong_status", REFUSAL_LABELS.wrong_status);
    }
    const at = new Date();
    const after = await this.#save(tx, row, takenBy(row, carrier, at), at);
    await this.#recordCarrier(tx, actor, row, after, {
      ...{ type: "give_to_carrier", at, note: null },
      details: { carrier: carrier.name, number: after.carrierNumber },
    });
    return after;
  }

  /** ما حدث للشحنة عند الشركة. من يناديها أقفل الشحنة وفحص أنها عندها وأن الخبر ممكن */
  async carrierSaid(
    tx: Tx,
    by: CountedBy,
    given: ShipmentRow,
    said: CarrierSaid,
    { note, happenedAt }: { note: string | null; happenedAt: Date | null },
  ): Promise<ShipmentRow> {
    const now = new Date();
    const row = await withOrderFee(tx, given, said.type);
    const place = said.type === "postpone" ? await workplaceOf(tx, row.currentBranchId) : null;
    // بكلامها هي: معناه عندنا فقط، بلا تفصيل
    const reason =
      said.type === "fail_attempt" ? await reasonOf(tx, "failure", said.reason) : NO_REASON;
    const after = await this.#save(tx, row, patchSaid(row, said, { now, place, reason }), now);
    if (said.type === "deliver" && said.agreed) {
      const signed = {
        ...{ actorId: by?.id ?? null, actorName: by?.fullName ?? row.carrierName },
        branchId: row.currentBranchId,
      };
      await splitOff(tx, { at: now, signed, before: row }, said.agreed);
    }
    await this.#recordCarrier(tx, by, row, after, {
      ...{ type: said.type, at: now, note },
      details: carrierDetails(row, after, said, happenedAt),
    });
    return after;
  }

  async #recordCarrier(
    tx: Tx,
    by: Actor | CountedBy,
    before: ShipmentRow,
    after: ShipmentRow,
    { details, ...happening }: Omit<OutsideHappening, "note"> & { note: string | null },
  ): Promise<void> {
    await recordEvent(tx, after, {
      ...happening,
      actorId: by?.id ?? null,
      actorName: by?.fullName ?? before.carrierName ?? after.carrierName,
      branchId: after.currentBranchId,
      reason: happening.type === "fail_attempt" ? after.failureReason : null,
      details,
    });
    const actor = by && "role" in by ? by : null;
    // لم تصلها تغييراتنا في وقتها، فلا يُرفض خبرها بها
    await this.#events.shipment(tx, { ...happening, actor, before, after, knownAt: new Date(0) });
  }

  async #recordFor(
    tx: Tx,
    author: AnyAuthor | SystemAuthor,
    before: ShipmentRow,
    after: ShipmentRow,
    { details, ...happening }: OutsideHappening,
  ): Promise<void> {
    await recordEvent(tx, after, { ...happening, ...signedBy(author, before), details });
    const actor = "actor" in author ? author.actor : null;
    await this.#events.shipment(tx, { ...happening, actor, before, after });
  }

  /** انتهت مدة البحث، فيعلنها النظام ولا ينتظر أحداً. من يناديها أقفل الشحنة وفحص حالتها */
  async declareLost(tx: Tx, given: ShipmentRow, note: string): Promise<void> {
    const at = new Date();
    const row = await withOrderFee(tx, given, "declare_lost");
    const after = await this.#save(tx, row, { ...LOST }, at);
    await recordEvent(tx, after, {
      at,
      type: "declare_lost",
      actorId: null,
      actorName: null,
      branchId: after.currentBranchId,
      note,
    });
    await this.#events.shipment(tx, {
      type: "declare_lost",
      at,
      actor: null,
      note,
      before: row,
      after,
    });
  }

  async #courierFor(
    tx: Tx,
    actor: Actor,
    row: ShipmentRow,
    { operation }: OperationInput,
    courierId = actor.id,
  ): Promise<Step["courier"]> {
    if (courierId === actor.id) return actor;
    // من هي بعهدته الآن معروف، ولو أُوقف حسابه أو نُقل
    if (OPERATIONS[operation].holderOnly) {
      return { id: courierId, fullName: row.holderName ?? "" };
    }
    return courierAt(tx, courierId, row.currentBranchId);
  }

  async #save(tx: Tx, row: ShipmentRow, patch: ShipmentPatch, now: Date): Promise<ShipmentRow> {
    if (Object.keys(patch).length === 0) return row;
    if (patch.status && patch.status !== row.status) patch.statusChangedAt ??= now;
    const [after] = await tx
      .update(shipments)
      .set(patch)
      .where(eq(shipments.id, row.id))
      .returning();
    if (!after) throw notFound("الشحنة");
    return after;
  }
}
