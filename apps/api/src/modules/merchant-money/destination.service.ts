/** صاحب الحساب يسجل من يستلم ماله وكيف. يحتاج رمزاً جديداً، ويوقف خروج المال يوماً */
import type { PayoutDestination, payoutDestinationBody } from "@dahab/shared";
import { eq } from "drizzle-orm";
import type { z } from "zod";
import { type Db, elevated } from "../../db/client.ts";
import { merchants } from "../../db/schema/index.ts";
import type { RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import type { Member } from "../../lib/member.ts";
import type { PhoneCodes } from "../merchant-team/phone-codes.ts";
import { lockMerchantMoney } from "../payouts/dues.ts";
import { destinationOf } from "../payouts/payout-destination.ts";

/** إذا غيّرها من سرق هاتفه، يبقى له يوم لينتبه */
const HOLD_HOURS = 24;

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
      if (method === before.method && names.join() === before.receivers.join()) return before;
      await elevated(tx, () =>
        tx
          .update(merchants)
          .set({
            payoutMethod: method,
            payoutReceivers: names,
            payoutsHeldUntil: new Date(Date.now() + HOLD_HOURS * 3_600_000),
          })
          .where(eq(merchants.id, merchantId)),
      );
      await writeAudit(tx, meta, {
        ...{ actor: null, member, merchantId, branchId },
        action: "merchant.destination_set",
        entity: { id: merchantId, label: merchantName },
        before: { method: before.method, receivers: before.receivers },
        after: { method, receivers: names },
      });
      return destinationOf(tx, merchantId);
    });
  }
}
