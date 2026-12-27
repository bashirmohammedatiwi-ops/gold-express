/** كل خطوة وحدها: ما تغيّره في البضاعة وقرارها. من يحق له فحصه company-goods.service.ts */
import { can, type GoodsStep, type GoodsStepBody, goodsPeople } from "@dahab/shared";
import { and, eq, isNull } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { goodsPhotos, users } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { AppError, invalidField } from "../../lib/errors.ts";
import { boxOf } from "../../lib/ledger.ts";
import { addLine, postCarrier } from "../carriers/carrier-money.ts";
import { isPaidByCarrier } from "./goods-bearers.ts";
import {
  addGoodsEvent,
  closeLateCase,
  type DecisionRow,
  type LockedGoods,
  saveDecision,
  saveGoods,
} from "./goods-file.ts";
import { takePrice } from "./goods-money.ts";
import { whyWaits } from "./goods-waits.ts";

/** ما يُكتب مع هذه الخطوة */
export type Of<Step extends GoodsStep> = Extract<GoodsStepBody, { step: Step }>;

export const note = (
  tx: Tx,
  { row, decision }: LockedGoods,
  step: GoodsStep,
  actor: Actor,
  written: string,
) => addGoodsEvent(tx, { goodsId: row.id, decisionId: decision?.id ?? null }, step, actor, written);

/** من رصيده يقرره من يوافق على التعويضات، ونقداً يستلمه صاحب صندوق */
export function repaidTo(actor: Actor, way: Of<"give_back">["way"]) {
  if (way === "cash") {
    if (!can(actor, "cash.receive")) throw invalidField("way", "النقد يستلمه المحاسب في صندوقه");
    return boxOf(actor);
  }
  if (!can(actor, "compensations.approve")) {
    throw invalidField("way", "الخصم من رصيده يسجله المدير أو الإدارة العامة");
  }
  return null;
}

export async function receive(
  tx: Tx,
  actor: Actor,
  goods: LockedGoods,
  written: string,
): Promise<void> {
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

export async function approve(tx: Tx, actor: Actor, goods: LockedGoods, written: string) {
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

export async function endDecision(
  tx: Tx,
  actor: Actor,
  goods: LockedGoods,
  { step, note: written }: Of<"refuse" | "cancel">,
) {
  const status = step === "refuse" ? "refused" : "cancelled";
  await saveDecision(tx, liveOf(goods).id, { status, endedAt: new Date() });
  await note(tx, goods, step, actor, written);
}

export async function sell(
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
export async function destroy(tx: Tx, actor: Actor, goods: LockedGoods, written: string) {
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

export async function witness(tx: Tx, actor: Actor, goods: LockedGoods, written: string) {
  const endedAt = new Date();
  await saveDecision(tx, liveOf(goods).id, {
    ...{ status: "done", endedAt, witnessedBy: actor.id, witnessedByName: actor.fullName },
  });
  await saveGoods(tx, goods.row.id, { status: "destroyed", endedAt });
  await note(tx, goods, "witness", actor, written);
}

/** ت4 بثمن قطع لم ترجعها. إذا وصلت بعدها فهي لها */
export async function chargeCarrier(tx: Tx, actor: Actor, goods: LockedGoods, written: string) {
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
export const photosOf = (tx: Tx, goodsId: number, decisionId: number | null): Promise<number> =>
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
