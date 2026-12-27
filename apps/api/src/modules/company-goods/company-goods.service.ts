/** ما يُفعل ببضاعة صارت للشركة: تُستلم، ويُقترح بيعها أو إتلافها، ويقرر غير من اقترح، ثم تخرج */
import {
  type AuditAction,
  can,
  GOODS_KINDS,
  GOODS_STEPS,
  type GoodsStep,
  type GoodsStepBody,
  goodsPeople,
  type goodsProposalBody,
} from "@dahab/shared";
import { and, eq, isNull } from "drizzle-orm";
import type { z } from "zod";
import { type Db, elevated, type Tx } from "../../db/client.ts";
import { companyGoods, goodsDecisions, goodsPhotos, users } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { AppError, forbidden, invalidField } from "../../lib/errors.ts";
import { boxOf } from "../../lib/ledger.ts";
import { addLine, postCarrier } from "../carriers/carrier-money.ts";
import { addStep } from "../compensations/compensation-file.ts";
import type { OperationsService } from "../shipments/operations.service.ts";
import { isPaidByCarrier } from "./goods-bearers.ts";
import {
  addGoodsEvent,
  closeLateCase,
  type DecisionRow,
  goodsInScope,
  type LockedGoods,
  lockGoods,
  saveDecision,
  saveGoods,
} from "./goods-file.ts";
import { repay, takePrice } from "./goods-money.ts";
import { goodsStepsFor } from "./goods-rules.ts";
import { whyWaits } from "./goods-waits.ts";

type Proposal = z.output<typeof goodsProposalBody>;
type Of<Step extends GoodsStep> = Extract<GoodsStepBody, { step: Step }>;

const AUDITED: Record<GoodsStep, AuditAction> = {
  receive: "goods.received",
  propose: "goods.proposed",
  approve: "goods.approved",
  refuse: "goods.refused",
  cancel: "goods.cancelled",
  sell: "goods.sold",
  destroy: "goods.destroyed",
  witness: "goods.destroyed",
  give_back: "goods.returned",
  hand_over: "goods.handed_over",
  charge_carrier: "goods.charged",
  write_off: "goods.written_off",
};

export class CompanyGoodsService {
  readonly #db: Db;
  readonly #operations: OperationsService;

  constructor(db: Db, operations: OperationsService) {
    this.#db = db;
    this.#operations = operations;
  }

  propose(actor: Actor, id: number, body: Proposal, meta: RequestMeta): Promise<void> {
    return this.#do(actor, id, "propose", meta, body, async (tx, goods) => {
      const { row } = goods;
      if ((await photosOf(tx, row.id, null)) === 0) {
        throw new AppError(409, "needs_photo", "صوّرها أولاً. القرار والبيع يحتاجان صورتها");
      }
      const price = body.action === "sell" ? body.price : null;
      const proposal = { ...body, price, quotes: body.action === "sell" ? body.quotes : [] };
      const [decision] = await elevated(tx, () =>
        tx
          .insert(goodsDecisions)
          .values({
            ...{ ...proposal, goodsId: row.id, neededPeople: goodsPeople(proposal, row.cost) },
            ...{ proposedBy: actor.id, proposedByName: actor.fullName },
          })
          .returning({ id: goodsDecisions.id }),
      );
      const about = { goodsId: row.id, decisionId: decision?.id ?? null };
      await addGoodsEvent(tx, about, "propose", actor, body.note);
    });
  }

  step(actor: Actor, id: number, body: GoodsStepBody, meta: RequestMeta): Promise<void> {
    return this.#do(actor, id, body.step, meta, body, (tx, goods) =>
      this.#take(tx, actor, goods, body),
    );
  }

  /** تُقرأ في نطاق المستخدم وتُقفل، ثم يُفحص حقه، ثم يُنفذ ويُسجل */
  #do(
    actor: Actor,
    id: number,
    step: GoodsStep,
    meta: RequestMeta,
    written: object,
    act: (tx: Tx, goods: LockedGoods) => Promise<void>,
  ): Promise<void> {
    return this.#db.asActor(actor, async (tx) => {
      const goods = await lockGoods(tx, and(eq(companyGoods.id, id), goodsInScope(actor)));
      if (!goodsStepsFor(actor, goods).includes(step)) {
        throw forbidden(`«${GOODS_STEPS[step]}» ليست لك في هذه البضاعة الآن`);
      }
      await act(tx, goods);
      const { step: _, ...after } = { step, ...written };
      await writeAudit(tx, meta, {
        ...{ actor, action: AUDITED[step], branchId: goods.row.branchId },
        entity: { id, label: `${GOODS_KINDS[goods.row.kind]}، ${goods.shipment.number}` },
        after,
      });
    });
  }

  async #take(tx: Tx, actor: Actor, goods: LockedGoods, body: GoodsStepBody): Promise<void> {
    switch (body.step) {
      case "receive":
        return receive(tx, actor, goods, body.note);
      case "approve":
        return approve(tx, actor, goods, body.note);
      case "refuse":
      case "cancel":
        return endDecision(tx, actor, goods, body);
      case "sell":
        return sell(tx, actor, goods, body);
      case "destroy":
        return destroy(tx, actor, goods, body.note);
      case "witness":
        return witness(tx, actor, goods, body.note);
      case "give_back":
        return this.#giveBack(tx, actor, goods, body);
      case "hand_over":
        await saveGoods(tx, goods.row.id, { status: "given", endedAt: new Date() });
        return note(tx, goods, "hand_over", actor, `استلمها ${body.receiverName}`);
      case "charge_carrier":
        return chargeCarrier(tx, actor, goods, body.note);
      case "write_off":
        await saveGoods(tx, goods.row.id, { status: "lost", endedAt: new Date() });
        await closeLateCase(tx, goods.row, {
          ...{ outcome: "company_bears", actor, note: body.note },
        });
        return note(tx, goods, "write_off", actor, body.note);
    }
  }

  /** طلبها تاجرها قبل أن يصدر فيها قرار. الشحنة تعود إليه كأي راجع، والقطع يستلمها هنا */
  async #giveBack(
    tx: Tx,
    actor: Actor,
    goods: LockedGoods,
    { way, receiverName, note: why }: Of<"give_back">,
  ): Promise<void> {
    const { row, claim, decision, shipment } = goods;
    if (claim === null && receiverName === null) {
      throw invalidField("receiverName", "اكتب اسم من استلمها");
    }
    await repay(tx, actor, goods, repaidTo(actor, way));
    if (decision) await saveDecision(tx, decision.id, { status: "cancelled", endedAt: new Date() });
    await saveGoods(tx, row.id, { status: "returned", endedAt: new Date() });
    const by = claim === null ? `${why}. استلمها ${receiverName}` : why;
    await note(tx, goods, "give_back", actor, by);
    if (claim === null) return;
    await addStep(tx, claim, "take_back", actor, why);
    // من يستلم النقد لا يحرّك الشحنات في غير هذه الخطوة، وحقه فيها فُحص
    await elevated(tx, () => this.#operations.returnFoundTo(tx, { actor }, shipment, why));
  }
}

const note = (
  tx: Tx,
  { row, decision }: LockedGoods,
  step: GoodsStep,
  actor: Actor,
  written: string,
) => addGoodsEvent(tx, { goodsId: row.id, decisionId: decision?.id ?? null }, step, actor, written);

/** من رصيده يقرره من يوافق على التعويضات، ونقداً يستلمه صاحب صندوق */
function repaidTo(actor: Actor, way: Of<"give_back">["way"]) {
  if (way === "cash") {
    if (!can(actor, "cash.receive")) throw invalidField("way", "النقد يستلمه المحاسب في صندوقه");
    return boxOf(actor);
  }
  if (!can(actor, "compensations.approve")) {
    throw invalidField("way", "الخصم من رصيده يسجله المدير أو الإدارة العامة");
  }
  return null;
}

async function receive(tx: Tx, actor: Actor, goods: LockedGoods, written: string): Promise<void> {
  const { row } = goods;
  const storedAt = new Date();
  await saveGoods(tx, row.id, {
    status: (await isPaidByCarrier(tx, row)) ? "theirs" : "stored",
    ...{ heldAtId: actor.branchId, storedAt, endedAt: null },
    ...{ keptBy: actor.id, keptByName: actor.fullName },
    freeAt: row.freeAt ?? storedAt,
  });
  await closeLateCase(tx, row, { outcome: "arrived", actor, note: written });
  await note(tx, goods, "receive", actor, written);
}

const liveOf = ({ row, decision }: LockedGoods): DecisionRow => {
  if (!decision) throw new Error(`goods ${row.id} have no decision`);
  return decision;
};

/** البضاعة دليل حتى يُحسم كل كلام فيها. وما يفسد لا ينتظر: قرره شخصان بصوره */
async function assertFree(tx: Tx, { row }: LockedGoods, { isPerishable }: DecisionRow) {
  const why = isPerishable ? null : await whyWaits(tx, row);
  if (why) throw new AppError(409, "goods_wait", why);
}

async function approve(tx: Tx, actor: Actor, goods: LockedGoods, written: string) {
  const decision = liveOf(goods);
  await assertFree(tx, goods, decision);
  // ربما زاد ما دفعناه عنها بعد الاقتراح
  const neededPeople = goodsPeople(decision, goods.row.cost);
  await note(tx, goods, "approve", actor, written);
  await saveDecision(tx, decision.id, {
    neededPeople,
    ...(goods.approvals.length + 1 >= neededPeople && {
      ...{ status: "approved", approvedAt: new Date() },
    }),
  });
}

async function endDecision(
  tx: Tx,
  actor: Actor,
  goods: LockedGoods,
  { step, note: written }: Of<"refuse" | "cancel">,
) {
  const status = step === "refuse" ? "refused" : "cancelled";
  await saveDecision(tx, liveOf(goods).id, { status, endedAt: new Date() });
  await note(tx, goods, step, actor, written);
}

async function sell(
  tx: Tx,
  actor: Actor,
  goods: LockedGoods,
  { buyerName, buyerPhone, amount }: Of<"sell">,
) {
  const decision = liveOf(goods);
  await assertFree(tx, goods, decision);
  if (amount < (decision.price ?? 0)) {
    throw invalidField("amount", "أقل من السعر المكتوب، ويحتاج قراراً جديداً");
  }
  const workers = await elevated(tx, () => tx.$count(users, eq(users.phone, buyerPhone)));
  if (workers > 0) {
    throw invalidField("buyerPhone", "هذا هاتف موظف أو مندوب عندنا، ولا يشتريها من يعمل معنا");
  }
  const { id } = decision;
  await takePrice(tx, actor, goods, { price: amount, decisionId: id, buyer: buyerName });
  const doneAt = new Date();
  await saveDecision(tx, id, {
    ...{ status: "done", endedAt: doneAt, buyerName, buyerPhone, soldFor: amount },
    ...{ doneBy: actor.id, doneByName: actor.fullName, doneAt },
  });
  await saveGoods(tx, goods.row.id, { status: "sold", endedAt: doneAt });
  await note(tx, goods, "sell", actor, `اشتراها ${buyerName}`);
}

/** أُتلفت في الفرع ومعها محضر مصور. تبقى معلقة حتى يوقعه شخص من خارجه */
async function destroy(tx: Tx, actor: Actor, goods: LockedGoods, written: string) {
  const decision = liveOf(goods);
  await assertFree(tx, goods, decision);
  if ((await photosOf(tx, goods.row.id, decision.id)) === 0) {
    throw new AppError(409, "needs_record", "صوّر محضر الإتلاف أولاً");
  }
  await saveDecision(tx, decision.id, {
    ...{ doneBy: actor.id, doneByName: actor.fullName, doneAt: new Date() },
  });
  await note(tx, goods, "destroy", actor, written);
}

async function witness(tx: Tx, actor: Actor, goods: LockedGoods, written: string) {
  const endedAt = new Date();
  await saveDecision(tx, liveOf(goods).id, {
    ...{ status: "done", endedAt, witnessedBy: actor.id, witnessedByName: actor.fullName },
  });
  await saveGoods(tx, goods.row.id, { status: "destroyed", endedAt });
  await note(tx, goods, "witness", actor, written);
}

/** ت4 بثمن قطع لم ترجعها. إذا وصلت بعدها فهي لها */
async function chargeCarrier(tx: Tx, actor: Actor, goods: LockedGoods, written: string) {
  const { row, shipment } = goods;
  const { carrierId, cost } = row;
  if (carrierId === null) throw new Error(`goods ${row.id} are at no carrier`);
  const at = new Date();
  await addLine(tx, shipment, { kind: "goods_lost", carrierId, amount: cost, at });
  await postCarrier(
    tx,
    shipment,
    { kind: "carrier_charged", carrierId, change: cost, at, actor },
    { account: "compensation_recovery", change: cost },
    written,
  );
  await saveGoods(tx, row.id, { status: "lost", endedAt: at });
  await closeLateCase(tx, row, { outcome: "carrier_bears", actor, note: written });
  await note(tx, goods, "charge_carrier", actor, written);
}

/** صور البضاعة، أو صور محضر هذا القرار */
const photosOf = (tx: Tx, goodsId: number, decisionId: number | null): Promise<number> =>
  elevated(tx, () =>
    tx.$count(
      goodsPhotos,
      and(
        eq(goodsPhotos.goodsId, goodsId),
        decisionId === null
          ? isNull(goodsPhotos.decisionId)
          : eq(goodsPhotos.decisionId, decisionId),
      ),
    ),
  );
