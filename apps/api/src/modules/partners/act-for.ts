/**
 * طلب من نظام الشريك باسم أحد تجاره: يعمل بالصف الذي أعطاه إياه هذا التاجر، وبما يستطيعه مفتاحاه
 * معاً. الصف مدير متجر، وعمل كل مفتاح بعض عمله، فيكفي عمل مفتاح الشريك.
 */
import { and, eq, isNull } from "drizzle-orm";
import { type Db, elevated } from "../../db/client.ts";
import { merchantKeys, partnerLinks, partners } from "../../db/schema/index.ts";
import { AppError } from "../../lib/errors.ts";
import type { Member } from "../../lib/member.ts";
import { loadWorker } from "../merchant-team/places.ts";

const unknown = () => new AppError(404, "unknown_merchant", "ليس من تجارك، أو لم يوافق صاحبه بعد");

export const actFor = (db: Db, partner: Member, merchantId: number): Promise<Member> =>
  db.asSystem(async (tx) => {
    // مفتاح لمتجر واحد عند الشريك لا يصل تجاره
    if (!partner.allStores) throw unknown();
    const [link] = await tx
      .select({ keyId: merchantKeys.memberId, pausedAt: merchantKeys.pausedAt })
      .from(partnerLinks)
      .innerJoin(
        partners,
        and(eq(partners.merchantId, partnerLinks.partnerId), isNull(partners.stoppedAt)),
      )
      .innerJoin(merchantKeys, eq(merchantKeys.memberId, partnerLinks.keyId))
      .where(
        and(
          eq(partnerLinks.partnerId, partner.merchantId),
          eq(partnerLinks.merchantId, merchantId),
          eq(partnerLinks.status, "active"),
        ),
      );
    const member = link && (await elevated(tx, () => loadWorker(tx, link.keyId)));
    if (!member) throw unknown();
    if (link.pausedAt) {
      throw new AppError(403, "key_paused", "توقف الربط مع هذا التاجر لاستعمال غريب. يعيده صاحبه");
    }
    const powers = member.powers.filter((power) => partner.powers.includes(power));
    return { ...member, job: partner.job, powers };
  });
