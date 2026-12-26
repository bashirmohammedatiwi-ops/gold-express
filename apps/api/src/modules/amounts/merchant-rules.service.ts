/** قواعد يكتبها صاحب الحساب مرة، فلا تتوقف الشحنة على مكالمة */
import type { MerchantRules } from "@dahab/shared";
import { eq } from "drizzle-orm";
import { type Db, elevated, onlyRow, type Tx } from "../../db/client.ts";
import { merchantRules, merchants } from "../../db/schema/index.ts";
import type { RequestMeta } from "../../lib/actor.ts";
import { changes, writeAudit } from "../../lib/audit.ts";
import type { Member } from "../../lib/member.ts";

export class MerchantRulesService {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  get(member: Member): Promise<MerchantRules> {
    return this.#db.asMember(member, (tx) => read(tx, member));
  }

  save(member: Member, rules: MerchantRules, meta: RequestMeta): Promise<MerchantRules> {
    return this.#db.asMember(member, async (tx) => {
      const { minPercent: least, ...before } = await read(tx, member);
      const { minPercent, ...open } = rules;
      await elevated(tx, async () => {
        await tx.update(merchants).set(open).where(eq(merchants.id, member.merchantId));
        await tx
          .insert(merchantRules)
          .values({ merchantId: member.merchantId, minPercent })
          .onConflictDoUpdate({ target: merchantRules.merchantId, set: { minPercent } });
      });
      const diff = changes(before, open);
      if (!diff && least === minPercent) return rules;
      await writeAudit(tx, meta, {
        actor: null,
        member,
        merchantId: member.merchantId,
        branchId: member.branchId,
        action: "merchant.rules_updated",
        entity: { id: member.merchantId, label: member.merchantName },
        // السجل يقرؤه غير صاحب الحساب، فلا تُكتب فيه نسبته
        ...diff,
      });
      return rules;
    });
  }
}

const read = (tx: Tx, { merchantId }: Member): Promise<MerchantRules> =>
  elevated(tx, async () =>
    onlyRow(
      await tx
        .select({
          allowOpen: merchants.allowOpen,
          allowPartial: merchants.allowPartial,
          minPercent: merchantRules.minPercent,
        })
        .from(merchants)
        .leftJoin(merchantRules, eq(merchantRules.merchantId, merchants.id))
        .where(eq(merchants.id, merchantId)),
    ),
  );
