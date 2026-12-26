/** رد فريق التاجر على طلب المبلغ، وتغييره من عنده. ما يتجاوز حد الموظف يذهب إلى صاحب الحساب */
import {
  formatMoney,
  memberCan,
  type OwnAmountAnswer,
  type OwnAmountAsk,
  type OwnAmountBody,
} from "@dahab/shared";
import { and, eq } from "drizzle-orm";
import { type Db, elevated, type Tx } from "../../db/client.ts";
import { amountRequests, merchantMembers, shipments } from "../../db/schema/index.ts";
import type { RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { AppError, forbidden, invalidField, notFound } from "../../lib/errors.ts";
import type { Member } from "../../lib/member.ts";
import { shipmentsOfMember } from "../../lib/scope.ts";
import { lockOwn } from "../merchant-shipments/own-shipment-row.ts";
import type { ShipmentRow } from "../shipments/shipment-row.ts";
import {
  type AmountRow,
  assertWaiting,
  endAmount,
  waitingAmountOf,
  wasAmountAsked,
} from "./amount-file.ts";
import { type AmountWriter, amountStopped } from "./amount-writer.ts";
import { asksWaitingFor, mayAskAmount, overLimit } from "./own-amount-view.ts";

export class OwnAmountsService {
  readonly #db: Db;
  readonly #writer: AmountWriter;

  constructor(db: Db, writer: AmountWriter) {
    this.#db = db;
    this.#writer = writer;
  }

  waiting(member: Member): Promise<OwnAmountAsk[]> {
    return this.#db.asMember(member, (tx) => asksWaitingFor(tx, member));
  }

  /** أول رد هو المعتمد. يُرجع رقم الشحنة */
  answer(member: Member, id: number, answer: OwnAmountAnswer, meta: RequestMeta): Promise<string> {
    if (!memberCan(member, "amount.approve")) throw forbidden("ليست لديك صلاحية");
    return this.#db.asMember(member, async (tx) => {
      const [found] = await tx
        .select({ number: shipments.number })
        .from(amountRequests)
        .innerJoin(shipments, eq(shipments.id, amountRequests.shipmentId))
        .where(and(eq(amountRequests.id, id), shipmentsOfMember(member)));
      if (!found) throw notFound("طلب المبلغ");
      const row = await lockOwn(tx, member, found.number);
      const request = await assertWaiting(tx, { id });
      if (request.ownerOnly && member.job !== "owner") {
        throw new AppError(409, "at_owner", "وصل هذا الطلب صاحب الحساب، ويرد عليه هو");
      }
      if (answer === "to_owner") {
        await endAmount(tx, id, { status: "waiting", ownerOnly: true, ownerFrom: new Date() });
        await log(tx, meta, member, "own_shipment.amount_to_owner", row, request);
      } else if (answer === "refuse") {
        await this.#writer.refuse(tx, row, request, signer(member));
        await log(tx, meta, member, "own_shipment.amount_refused", row, request);
      } else {
        await assertWithinLimit(tx, member, request);
        await this.#approve(tx, meta, member, row, request);
      }
      return row.number;
    });
  }

  ask(member: Member, number: string, body: OwnAmountBody, meta: RequestMeta): Promise<void> {
    if (!mayAskAmount(member)) throw forbidden("ليست لديك صلاحية");
    return this.#db.asMember(member, async (tx) => {
      const row = await lockOwn(tx, member, number);
      const { requestId, amount: after } = body;
      if (await wasAmountAsked(tx, { askedByMember: member.id }, row, requestId)) return;
      if (row.status === "new") {
        throw new AppError(409, "edit_it", "لم نستلمها بعد. يُعدّل مبلغها من بياناتها");
      }
      const stopped = await amountStopped(tx, row);
      if (stopped) throw new AppError(409, "change_not_allowed", stopped.merchant);
      if (after === row.codAmount) throw invalidField("amount", "هذا مبلغها الآن");
      const change = { shipmentId: row.id, before: row.codAmount, after };
      const approves = await mayApprove(tx, member, change);
      if (!approves) await assertNoneOfOurs(tx, row);
      const request = await this.#writer.open(tx, { member }, row, { requestId, after });
      if (approves) {
        await this.#approve(tx, meta, member, row, request);
      } else {
        await log(tx, meta, member, "own_shipment.amount_asked", row, request);
      }
    });
  }

  async #approve(
    tx: Tx,
    meta: RequestMeta,
    member: Member,
    row: ShipmentRow,
    request: AmountRow,
  ): Promise<void> {
    await this.#writer.approve(tx, row, request, {
      ...{ way: "app", author: { member }, member: signer(member) },
    });
    await log(tx, meta, member, "own_shipment.amount_approved", row, request);
  }
}

const signer = ({ id, fullName }: Member) => ({ id, name: fullName });

/** موافقتان معاً لموظف واحد على شحنتين تُحسبان واحدة بعد الأخرى */
const holdLimits = (tx: Tx, { id }: Member) =>
  elevated(tx, () =>
    tx
      .select({ id: merchantMembers.id })
      .from(merchantMembers)
      .where(eq(merchantMembers.id, id))
      .for("no key update"),
  );

type Cut = Pick<AmountRow, "shipmentId" | "before" | "after">;
async function mayApprove(tx: Tx, member: Member, cut: Cut): Promise<boolean> {
  if (!memberCan(member, "amount.approve")) return false;
  await holdLimits(tx, member);
  return (await overLimit(tx, member, cut)) === null;
}

/** طلبنا ينتظر جواباً، وقد يكون المندوب عند الباب. لا يحل محله إلا مبلغ يُنفذ الآن */
async function assertNoneOfOurs(tx: Tx, row: ShipmentRow): Promise<void> {
  const waiting = await waitingAmountOf(tx, row.id);
  if (!waiting?.askedBy) return;
  const text = `طلب ${waiting.askedByName} ${formatMoney(waiting.after)} وينتظر الرد. يُرد عليه أولاً`;
  throw new AppError(409, "amount_waiting", text);
}

async function assertWithinLimit(tx: Tx, member: Member, request: AmountRow): Promise<void> {
  await holdLimits(tx, member);
  const why = await overLimit(tx, member, request);
  if (why) throw new AppError(409, "over_limit", `${why}. أرسلها إلى صاحب الحساب`);
}

type AmountAction = `own_shipment.amount_${"asked" | "approved" | "refused" | "to_owner"}`;
const log = (
  tx: Tx,
  meta: RequestMeta,
  member: Member,
  action: AmountAction,
  { number, recipientName }: ShipmentRow,
  { before, after }: AmountRow,
) =>
  writeAudit(tx, meta, {
    actor: null,
    member,
    merchantId: member.merchantId,
    branchId: member.branchId,
    action,
    entity: { id: number, label: recipientName ?? number },
    before: { codAmount: before },
    after: { codAmount: after },
  });
