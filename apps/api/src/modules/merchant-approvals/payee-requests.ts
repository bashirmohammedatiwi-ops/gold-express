/** من يستلم مال التاجر والرسائل مغلقة: يطلبه صاحب الحساب برمز تطبيقه، وتتصل به الإدارة العامة قبل أن يسري */
import type { CallDecision, PayeeRequest } from "@dahab/shared";
import { and, eq, isNull } from "drizzle-orm";
import { type Db, elevated, type Tx } from "../../db/client.ts";
import { branches, merchants, payeeRequests } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { AppError, notFound } from "../../lib/errors.ts";
import { lockMerchantMoney } from "../payouts/dues.ts";
import { assertOffice, countTry, triesOf, untriedFirst } from "./calls.ts";

const IS_OPEN = isNull(payeeRequests.decidedAt);

export const readPayeeRequests = async (tx: Tx, limit: number): Promise<PayeeRequest[]> => {
  const rows = await tx
    .select({
      row: payeeRequests,
      ...{ merchantName: merchants.name, contractPhone: merchants.phone },
      now: { method: merchants.payoutMethod, receivers: merchants.payoutReceivers },
      branchName: branches.name,
    })
    .from(payeeRequests)
    .innerJoin(merchants, eq(merchants.id, payeeRequests.merchantId))
    .innerJoin(branches, eq(branches.id, merchants.branchId))
    .where(IS_OPEN)
    .orderBy(...untriedFirst(payeeRequests))
    .limit(limit);
  return rows.map(({ row, ...rest }) => ({
    ...{ id: row.id, merchantId: row.merchantId, ...rest },
    ...{ askedByName: row.askedByName, askedAt: row.askedAt.toISOString() },
    ...triesOf(row),
    wanted: { method: row.method, receivers: row.receivers },
  }));
};

export const decidePayee = (
  db: Db,
  actor: Actor,
  id: number,
  decision: CallDecision,
  meta: RequestMeta,
): Promise<void> => {
  assertOffice(actor);
  return db.asActor(actor, async (tx) => {
    const asked = await openRequest(tx, id);
    await lockMerchantMoney(tx, asked.merchantId);
    // غيّره صاحبه أو قرره زميل ونحن ننتظر
    const { merchantId, method, receivers, merchant } = await openRequest(tx, id);
    if (decision.answer === "no_answer") {
      await countTry(tx, payeeRequests, id);
      return;
    }
    const { note } = decision;
    const approve = decision.answer === "confirmed";
    if (approve && merchant.ownerHeldAt) {
      throw new AppError(409, "owner_held", "وافق على تفعيل حسابه أولاً");
    }
    await elevated(tx, async () => {
      await tx
        .update(payeeRequests)
        .set({
          ...{ isApproved: approve, note, decidedAt: new Date() },
          ...{ decidedBy: actor.id, decidedByName: actor.fullName },
        })
        .where(eq(payeeRequests.id, id));
      if (approve) {
        await tx
          .update(merchants)
          .set({ payoutMethod: method, payoutReceivers: receivers })
          .where(eq(merchants.id, merchantId));
      }
    });
    await writeAudit(tx, meta, {
      ...{ actor, merchantId, branchId: merchant.branchId },
      action: approve ? "merchant.destination_approved" : "merchant.destination_refused",
      entity: { id: merchantId, label: merchant.name },
      before: { method: merchant.payoutMethod, receivers: merchant.payoutReceivers },
      after: { method, receivers, note },
    });
  });
};

async function openRequest(tx: Tx, id: number) {
  const [found] = await tx
    .select({ row: payeeRequests, merchant: merchants })
    .from(payeeRequests)
    .innerJoin(merchants, eq(merchants.id, payeeRequests.merchantId))
    .where(and(eq(payeeRequests.id, id), IS_OPEN));
  if (!found) throw notFound("الطلب");
  return { ...found.row, merchant: found.merchant };
}
