/**
 * صاحب الحساب يسجل من يستلم ماله وكيف. يحتاج رمزاً جديداً، ويوقف خروج المال يوماً.
 * والرسائل مغلقة لا يسري إلا بعد أن تتصل به الإدارة العامة.
 */
import type { PayoutDestination, payoutDestinationBody } from "@dahab/shared";
import { and, eq, isNull } from "drizzle-orm";
import type { z } from "zod";
import { type Db, elevated, type Tx } from "../../db/client.ts";
import { merchants, payeeRequests } from "../../db/schema/index.ts";
import type { RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import type { Member } from "../../lib/member.ts";
import type { PhoneCodes } from "../merchant-team/phone-codes.ts";
import { lockMerchantMoney } from "../payouts/dues.ts";
import { destinationOf, heldFromNow } from "../payouts/payout-destination.ts";

export class DestinationService {
  readonly #db: Db;
  readonly #codes: PhoneCodes;

  constructor(db: Db, codes: PhoneCodes) {
    this.#db = db;
    this.#codes = codes;
  }

  async set(
    member: Member,
    { method, receivers, code }: z.output<typeof payoutDestinationBody>,
    meta: RequestMeta,
  ): Promise<PayoutDestination> {
    await this.#codes.assertRight(member.phone, "owner_action", code);
    return this.#db.asMember(member, async (tx) => {
      const { merchantId, merchantName, branchId } = member;
      await lockMerchantMoney(tx, merchantId);
      const before = await destinationOf(tx, merchantId);
      const names = [...new Set(receivers)];
      await this.#codes.spend(tx, member.phone, "owner_action", code);
      const isSame = method === before.method && names.join() === before.receivers.join();
      if (isSame && !before.waiting) return before;
      const waits = this.#codes.from !== "message";
      const payoutsHeldUntil = heldFromNow();
      await elevated(tx, async () => {
        if (before.waiting) await withdraw(tx, merchantId);
        const change = waits ? {} : { payoutMethod: method, payoutReceivers: names };
        await tx
          .update(merchants)
          .set({ ...change, payoutsHeldUntil })
          .where(eq(merchants.id, merchantId));
        if (waits && !isSame) {
          const askedByName = member.fullName;
          await tx
            .insert(payeeRequests)
            .values({ merchantId, method, receivers: names, askedByName });
        }
      });
      await writeAudit(tx, meta, {
        ...{ actor: null, member, merchantId, branchId },
        action: waits ? "merchant.destination_asked" : "merchant.destination_set",
        entity: { id: merchantId, label: merchantName },
        before: { method: before.method, receivers: before.receivers },
        after: { method, receivers: names },
      });
      return destinationOf(tx, merchantId);
    });
  }
}

/** كتب غيره قبل أن نتصل به. يبقى الأول في السجل */
const withdraw = (tx: Tx, merchantId: number) =>
  tx
    .update(payeeRequests)
    .set({ isApproved: false, note: "غيّره التاجر", decidedAt: new Date() })
    .where(and(eq(payeeRequests.merchantId, merchantId), isNull(payeeRequests.decidedAt)));
