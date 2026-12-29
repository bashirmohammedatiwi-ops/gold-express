/** صاحب الحساب يجيب شريكاً يريد أن يعمل باسمه. بلا جوابه لا يرى الشريك شيئاً */
import type { PartnerAsk, partnerAnswerBody } from "@dahab/shared";
import { and, asc, eq, isNull } from "drizzle-orm";
import type { z } from "zod";
import { type Db, elevated, type Tx } from "../../db/client.ts";
import { merchants, partnerLinks, partners } from "../../db/schema/index.ts";
import type { RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { AppError } from "../../lib/errors.ts";
import type { Member } from "../../lib/member.ts";
import type { PhoneCodes } from "../merchant-team/phone-codes.ts";
import { tellPartner } from "./link-end.ts";
import { giveKey, startedNow } from "./partner-links.ts";

export class PartnerAsks {
  readonly #db: Db;
  readonly #codes: PhoneCodes;

  constructor(db: Db, codes: PhoneCodes) {
    this.#db = db;
    this.#codes = codes;
  }

  async answer(
    member: Member,
    id: number,
    { agree, code }: z.output<typeof partnerAnswerBody>,
    meta: RequestMeta,
  ): Promise<void> {
    if (agree) {
      if (code === undefined) {
        throw new AppError(409, "code_needed", "الموافقة تحتاج رمزاً يصل هاتفك الآن");
      }
      await this.#codes.assertRight(member.phone, "owner_action", code);
    }
    await this.#db.asMember(member, async (tx) => {
      const ask = (await waitingAsks(tx, member)).find((one) => one.id === id);
      if (!ask) throw over();
      if (code !== undefined) await this.#codes.spend(tx, member.phone, "owner_action", code);
      await elevated(tx, async () => {
        const link = await decide(tx, id, agree);
        if (agree) {
          const partner = { merchantId: link.partnerId, merchantName: ask.partnerName };
          const keyId = await giveKey(tx, partner, member.merchantId);
          await tx.update(partnerLinks).set({ keyId }).where(eq(partnerLinks.id, id));
        }
        await tellPartner(tx, link);
      });
      await writeAudit(tx, meta, {
        ...{ actor: null, member, merchantId: member.merchantId, branchId: member.branchId },
        action: agree ? "partner.agreed" : "partner.refused",
        entity: { id, label: ask.partnerName },
      });
    });
  }
}

const over = () => new AppError(409, "already_answered", "انتهى هذا الطلب");

/** ضغطتان على الجواب: الثانية لا تجد ما ينتظر */
async function decide(tx: Tx, id: number, agree: boolean) {
  const [link] = await tx
    .update(partnerLinks)
    .set(
      agree ? { status: "active", ...startedNow() } : { status: "refused", decidedAt: new Date() },
    )
    .where(and(eq(partnerLinks.id, id), eq(partnerLinks.status, "waiting")))
    .returning();
  if (!link) throw over();
  return link;
}

/** اسم الشريك من حساب لا يراه التاجر، وصفوف الطلبات له وحده */
export async function waitingAsks(tx: Tx, { merchantId }: Member): Promise<PartnerAsk[]> {
  const rows = await elevated(tx, () =>
    tx
      .select({
        id: partnerLinks.id,
        partnerName: merchants.name,
        askedAt: partnerLinks.askedAt,
      })
      .from(partnerLinks)
      .innerJoin(
        partners,
        and(eq(partners.merchantId, partnerLinks.partnerId), isNull(partners.stoppedAt)),
      )
      .innerJoin(merchants, eq(merchants.id, partners.merchantId))
      .where(and(eq(partnerLinks.merchantId, merchantId), eq(partnerLinks.status, "waiting")))
      .orderBy(asc(partnerLinks.id)),
  );
  return rows.map((row) => ({ ...row, askedAt: row.askedAt.toISOString() }));
}
