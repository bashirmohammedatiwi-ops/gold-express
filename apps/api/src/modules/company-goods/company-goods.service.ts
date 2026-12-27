/** ما يُفعل ببضاعة صارت للشركة: تُستلم، ويُقترح بيعها أو إتلافها، ويقرر غير من اقترح، ثم تخرج */
import {
  type AuditAction,
  GOODS_KINDS,
  GOODS_STEPS,
  type GoodsStep,
  type GoodsStepBody,
  goodsPeople,
  type goodsProposalBody,
} from "@dahab/shared";
import { and, eq } from "drizzle-orm";
import type { z } from "zod";
import { type Db, elevated, type Tx } from "../../db/client.ts";
import { companyGoods, goodsDecisions } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { AppError, forbidden, invalidField } from "../../lib/errors.ts";
import { addStep } from "../compensations/compensation-file.ts";
import type { OperationsService } from "../shipments/operations.service.ts";
import {
  addGoodsEvent,
  closeLateCase,
  goodsInScope,
  type LockedGoods,
  lockGoods,
  saveDecision,
  saveGoods,
} from "./goods-file.ts";
import { repay } from "./goods-money.ts";
import { goodsStepsFor } from "./goods-rules.ts";
import {
  approve,
  chargeCarrier,
  destroy,
  endDecision,
  note,
  type Of,
  photosOf,
  receive,
  repaidTo,
  sell,
  witness,
} from "./goods-steps.ts";

type Proposal = z.output<typeof goodsProposalBody>;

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
