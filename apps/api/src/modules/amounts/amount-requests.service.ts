/** طلب المبلغ من عندنا: المندوب عند الزبون، أو المتابعة بعد مكالمة. ومعه الموافقة برمز */
import {
  type AmountRequest,
  type AmountRequestBody,
  type ComesBack,
  can,
  formatMoney,
  MOST_AMOUNT_ASKS,
  type OwnerCodeSent,
  passesRule,
  type ShipmentAmounts,
} from "@dahab/shared";
import { and, desc, eq, isNotNull } from "drizzle-orm";
import { type Db, elevated, onlyRow, type Tx } from "../../db/client.ts";
import { amountRequests, merchantRules, merchants, shipments } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { AppError, forbidden, invalidField, notFound } from "../../lib/errors.ts";
import { visibleAmount } from "../../lib/hidden-cash.ts";
import { shipmentsInScope } from "../../lib/scope.ts";
import { ownerOf } from "../merchant-team/owner-account.ts";
import type { PhoneCodes } from "../merchant-team/phone-codes.ts";
import { lockShipment, type ShipmentRow } from "../shipments/shipment-row.ts";
import {
  type AmountRow,
  assertWaiting,
  cutsOn,
  isLate,
  waitingAmountOf,
  wasAmountAsked,
  wishOf,
} from "./amount-file.ts";
import { type AmountWriter, amountStopped, isHolder } from "./amount-writer.ts";
import { comesBackOf } from "./comes-back.ts";
import { approvedWithCourier, GIVES_APPROVAL_CODE } from "./offline-approval.ts";

const SHOWN = 10;

export class AmountRequestsService {
  readonly #db: Db;
  readonly #writer: AmountWriter;
  readonly #codes: PhoneCodes;

  constructor(db: Db, writer: AmountWriter, codes: PhoneCodes) {
    this.#db = db;
    this.#writer = writer;
    this.#codes = codes;
  }

  ask(actor: Actor, number: string, body: AmountRequestBody): Promise<void> {
    return this.#db.asActor(actor, async (tx) => {
      const row = await lockShipment(tx, actor, number);
      if (!mayAsk(actor, row)) throw forbidden("يطلبه من بيده الشحنة، أو المتابعة");
      if (await wasAmountAsked(tx, { askedBy: actor.id }, row, body.requestId)) return;
      const stopped = await stoppedText(tx, row);
      if (stopped) throw new AppError(409, "change_not_allowed", stopped);
      const { requestId, amount: after, reason, note, back } = body;
      await assertMakesSense(tx, row, after, back);
      const waiting = await waitingAmountOf(tx, row.id);
      if (waiting && waiting.askedBy !== actor.id) {
        const who = `طلب ${waiting.askedByName} ${formatMoney(waiting.after)}`;
        throw new AppError(409, "amount_waiting", `${who}، وننتظر رد التاجر`);
      }
      await assertAskedFew(tx, row);
      const request = await this.#writer.open(tx, { actor }, row, {
        requestId,
        after,
        reason,
        note,
        back,
      });
      if (!back && (await isAcceptedAhead(tx, row, after))) {
        await this.#writer.approve(tx, row, request, {
          ...{ way: "rule", author: { actor }, member: null },
        });
      } else if (isHolder(row, request)) {
        await this.#writer.callMerchantLater(tx, row, request);
      }
    });
  }

  /** اتفقوا أن يرجع شيء، ثم أخذها الزبون كلها بمبلغها الأول */
  takeWhole(actor: Actor, number: string): Promise<void> {
    return this.#db.asActor(actor, async (tx) => {
      const row = await lockShipment(tx, actor, number);
      if (!mayAsk(actor, row)) throw forbidden("يغيّره من بيده الشحنة، أو المتابعة");
      const stopped = await amountStopped(tx, row);
      if (stopped) throw new AppError(409, "change_not_allowed", stopped.staff);
      await this.#writer.takeWhole(tx, actor, row);
    });
  }

  /** يصل صاحب الحساب وفيه الشحنة والمبلغ الجديد، ويقرؤه لمن يكلمه. يُرجع آخر رقمين من هاتفه */
  async sendCode(actor: Actor, id: number, meta: RequestMeta): Promise<OwnerCodeSent> {
    const { owner, about } = await this.#db.asActor(actor, (tx) => codeFor(tx, actor, id));
    await this.#codes.reserve(owner.phone, "amount_change", meta.ip);
    await this.#codes.send(owner.phone, "amount_change", about);
    return { tail: owner.phone.slice(-2), from: this.#codes.from };
  }

  async confirm(actor: Actor, id: number, code: string): Promise<void> {
    const { owner, about } = await this.#db.asActor(actor, (tx) => codeFor(tx, actor, id));
    await this.#codes.assertRight(owner.phone, "amount_change", code, about);
    await this.#db.asActor(actor, async (tx) => {
      const row = await lockShipment(tx, actor, (await findRequest(tx, actor, id)).number);
      const request = await assertWaiting(tx, { id });
      await this.#codes.spend(tx, owner.phone, "amount_change", code, about);
      await this.#writer.approve(tx, row, request, {
        ...{ way: "code", author: { actor }, member: owner, confirmedBy: actor.id },
      });
    });
  }

  ofShipment(actor: Actor, number: string): Promise<ShipmentAmounts> {
    return this.#db.asActor(actor, async (tx) => {
      const [found] = await tx
        .select({ row: shipments, amount: visibleAmount(actor) })
        .from(shipments)
        .where(and(eq(shipments.number, number), shipmentsInScope(actor)));
      if (!found) throw notFound("الشحنة");
      const { row, amount } = found;
      const items = await tx
        .select()
        .from(amountRequests)
        .where(eq(amountRequests.shipmentId, row.id))
        .orderBy(desc(amountRequests.id))
        .limit(SHOWN);
      return {
        items: items.map((item) => toRequest(item, amount === null)),
        asks:
          amount !== null && mayAsk(actor, row)
            ? { current: amount, stopped: await stoppedText(tx, row) }
            : null,
        confirms: can(actor, "shipments.follow_up"),
        givesCode:
          GIVES_APPROVAL_CODE.some((permission) => can(actor, permission)) &&
          (await approvedWithCourier(tx, row)) !== null,
      };
    });
  }
}

const mayAsk = (actor: Actor, row: ShipmentRow): boolean =>
  can(actor, "shipments.follow_up") ||
  (can(actor, "shipments.carry") && row.holderUserId === actor.id);

async function stoppedText(tx: Tx, row: ShipmentRow): Promise<string | null> {
  if (row.status === "new") return "لم نستلمها بعد. يُعدّل مبلغها من بياناتها";
  return (await amountStopped(tx, row))?.staff ?? null;
}

export async function assertMakesSense(
  tx: Tx,
  row: ShipmentRow,
  after: number,
  back: ComesBack | null,
): Promise<void> {
  const isPrepaid = row.codAmount === 0;
  if (!back && isPrepaid) {
    throw new AppError(409, "change_not_allowed", "مدفوعة مسبقاً، فلا مبلغ يُخفَّض");
  }
  // ثمن البديل قد يزيد. ومن أخذ قسماً من مدفوعة لا يدفع شيئاً
  if (back?.kind !== "swap" && after >= row.codAmount && !(isPrepaid && after === 0)) {
    throw invalidField("amount", `اكتب أقل من ${formatMoney(row.codAmount)}`);
  }
  // عدد القطع غير مكتوب في كثير من الشحنات، فيبقى 1 ولا يُقاس عليه
  const most = back?.kind === "partial" ? row.pieces - 1 : row.pieces;
  if (back && row.pieces > 1 && back.pieces > most) {
    throw invalidField("back.pieces", `فيها ${row.pieces} قطع، فأكثر ما يرجع ${most}`);
  }
  const stopped = back?.kind === "partial" ? await partialStopped(tx, row) : null;
  if (stopped) throw new AppError(409, "partial_not_allowed", stopped);
}
/** لماذا لا يأخذ الزبون قسماً منها. إذن التاجر قاعدة كتبها، وليس جواباً لهذه الشحنة */
export const partialStopped = async (tx: Tx, row: ShipmentRow): Promise<string | null> =>
  (await allowsPartial(tx, row))
    ? null
    : "لا يقبل هذا التاجر أن يأخذ الزبون قسماً منها. إما كلها، أو تُسجل «رفض الطلب»";

const allowsPartial = async (tx: Tx, { merchantId }: ShipmentRow): Promise<boolean> =>
  onlyRow(
    await elevated(tx, () =>
      tx
        .select({ allowPartial: merchants.allowPartial })
        .from(merchants)
        .where(eq(merchants.id, merchantId)),
    ),
  ).allowPartial;

/** كل طلب يصل التاجر، فلا يُساوَم به */
async function assertAskedFew(tx: Tx, row: ShipmentRow): Promise<void> {
  const ours = and(eq(amountRequests.shipmentId, row.id), isNotNull(amountRequests.askedBy));
  const asked = await elevated(tx, () => tx.$count(amountRequests, ours));
  if (asked < MOST_AMOUNT_ASKS) return;
  const text = `طُلب تغيير مبلغها ${MOST_AMOUNT_ASKS} مرات. الباقي يغيّره التاجر من تطبيقه`;
  throw new AppError(409, "asked_too_often", text);
}

/**
 * تُسأل قاعدة التاجر في أول طلب للشحنة وحده، وافقت أو لم توافق. لو سُئلت كل مرة لصعد من يطلب
 * قليلاً قليلاً حتى يعرف أقل ما يقبله التاجر.
 */
const isAcceptedAhead = (tx: Tx, row: ShipmentRow, after: number): Promise<boolean> =>
  elevated(tx, async () => {
    const [rules] = await tx
      .select({ minPercent: merchantRules.minPercent })
      .from(merchantRules)
      .where(eq(merchantRules.merchantId, row.merchantId));
    const original = row.codAmount + (await cutsOn(tx, row.id));
    if (!rules || !passesRule(rules.minPercent, original, after)) return false;
    return (await tx.$count(amountRequests, eq(amountRequests.shipmentId, row.id))) === 1;
  });

async function findRequest(tx: Tx, actor: Actor, id: number) {
  const [found] = await tx
    .select({ request: amountRequests, number: shipments.number, merchantId: shipments.merchantId })
    .from(amountRequests)
    .innerJoin(shipments, eq(shipments.id, amountRequests.shipmentId))
    .where(and(eq(amountRequests.id, id), shipmentsInScope(actor)));
  if (!found) throw notFound("طلب المبلغ");
  return found;
}

/** من يصله الرمز، وما يخصه. لا يصلح لشحنة أو مبلغ غيرهما */
async function codeFor(tx: Tx, actor: Actor, id: number) {
  const { request, number, merchantId } = await findRequest(tx, actor, id);
  const waiting = await assertWaiting(tx, request);
  return {
    owner: await ownerOf(tx, merchantId),
    about: `${number}: ${wishOf(waiting)}`,
  };
}

const toRequest = (row: AmountRow, isHidden: boolean): AmountRequest => ({
  id: row.id,
  before: isHidden ? null : row.before,
  after: isHidden ? null : row.after,
  kind: row.kind,
  back: comesBackOf(row),
  reason: row.reason,
  note: row.note,
  status: isLate(row) ? "expired" : row.status,
  askedAt: row.askedAt.toISOString(),
  askedByName: row.askedByName,
  dueAt: row.dueAt?.toISOString() ?? null,
  way: row.way,
  answeredAt: row.answeredAt?.toISOString() ?? null,
  answeredByName: row.answeredByName,
});
