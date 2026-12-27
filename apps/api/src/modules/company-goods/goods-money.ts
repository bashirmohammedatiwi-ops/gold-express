/** مال البضاعة: ثمن بيعها ومن يستفيد منه (ت11)، وما يعيده تاجرها إذا استرجعها (ت6 وت6 ب) */
import {
  type Box,
  differenceReturnedLines,
  formatMoney,
  goodsSaleLines,
  shareOfSale,
} from "@dahab/shared";
import { elevated, type Tx } from "../../db/client.ts";
import type { Actor } from "../../lib/actor.ts";
import { AppError, invalidField } from "../../lib/errors.ts";
import { boxOf, postEntry } from "../../lib/ledger.ts";
import { addLine, lineOf, postCarrier } from "../carriers/carrier-money.ts";
import { lowerClaim, relieve } from "../charges/charge-debt.ts";
import { addReadyDue, takeBack } from "../compensations/compensation-money.ts";
import { sumsOf } from "../payouts/balances.ts";
import { recountOpenPayout } from "../payouts/dues.ts";
import { borneFor } from "./goods-bearers.ts";
import type { LockedGoods } from "./goods-file.ts";

export async function takePrice(
  tx: Tx,
  actor: Actor,
  { row, shipment }: LockedGoods,
  { price, decisionId, buyer }: { price: number; decisionId: number; buyer: string },
): Promise<void> {
  const at = new Date();
  const borne = await borneFor(tx, row);
  await postEntry(tx, {
    ...{ kind: "goods_sold", at, branchId: row.branchId, actor },
    lines: goodsSaleLines(boxOf(actor), row.branchId, price),
    ...{ shipmentId: row.shipmentId, documentId: decisionId, note: `المشتري ${buyer}` },
  });
  const { employee, carrier } = shareOfSale({ cost: row.cost, ...borne }, price);
  const note = `نصيبه من ثمن بضاعة بيعت بـ ${formatMoney(price)}`;
  if (employee > 0) await relieve(tx, row.caseId, employee, actor, note);
  // بيعت لأنها تفسد وإجراء تحميله ما زال مفتوحاً: لا يُحمّل ما عاد ثمنه
  else if (row.kind !== "leftover") {
    await lowerClaim(tx, row.caseId, Math.max(0, row.cost - price), actor, note);
  }
  if (carrier === 0) return;
  const carrierId = (await lineOf(tx, row.shipmentId, "lost"))?.carrierId ?? row.carrierId;
  if (carrierId === null) throw new Error(`goods ${row.id} are borne by no carrier`);
  await addLine(tx, shipment, { kind: "goods_sold", carrierId, amount: -carrier, at });
  await postCarrier(
    tx,
    shipment,
    { kind: "carrier_shared", carrierId, change: -carrier, at, actor },
    { account: "compensation_recovery", change: -carrier },
    note,
  );
}

/** يعيد ما دفعناه عنها كاملاً قبل أن تخرج. box إذا أعاده نقداً، وnull من رصيده */
export async function repay(
  tx: Tx,
  actor: Actor,
  { row, claim }: LockedGoods,
  box: Box | null,
): Promise<void> {
  if (claim && claim.status !== "paid") {
    throw new AppError(409, "claim_open", "اعتراض تاجرها لم يُحسم بعد");
  }
  if (box === null) await assertCovers(tx, row);
  if (claim) return takeBack(tx, claim, actor, box);
  const at = new Date();
  const { merchantId, branchId, shipmentId, cost } = row;
  await postEntry(tx, {
    ...{ kind: "difference_returned", at, branchId, actor, shipmentId, documentId: row.id },
    lines: differenceReturnedLines(box ? { box } : { merchantId }, branchId, cost),
  });
  if (box) return;
  await addReadyDue(tx, {
    ...{ kind: "difference_returned", at, amount: -cost },
    ...{ merchantId, shipmentId, branchId },
  });
  await recountOpenPayout(tx, merchantId);
}

async function assertCovers(tx: Tx, { merchantId, cost }: LockedGoods["row"]): Promise<void> {
  const { ready } = await elevated(tx, () => sumsOf(tx, merchantId));
  if (ready >= cost) return;
  throw invalidField(
    "way",
    `رصيده القابل للسحب ${formatMoney(Math.max(0, ready))}، والمطلوب ${formatMoney(cost)}. يعيده نقداً`,
  );
}
