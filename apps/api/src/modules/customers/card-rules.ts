/** ما يمنع البطاقة أو ينقصها: قرار الإدارة عن التاجر، وطلب الزبون، وحذفه من سجل التاجر */
import { and, eq, inArray } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { customerPrivacy, customerRemovals, merchantCards } from "../../db/schema/index.ts";

export interface CardRules {
  hidesAddress: boolean;
  scoreFrom: Date | null;
  /** حذفه هذا التاجر من سجله */
  removedAt: Date | null;
}

/** من يبحث لا يقرأ هذه الجداول، ولا يُقال له لماذا لا يرى */
export const isStoppedFor = (tx: Tx, merchantId: number): Promise<boolean> =>
  elevated(tx, async () => {
    const [card] = await tx
      .select({ isStopped: merchantCards.isStopped })
      .from(merchantCards)
      .where(eq(merchantCards.merchantId, merchantId));
    return card?.isStopped ?? false;
  });

export const rulesFor = (tx: Tx, merchantId: number, marks: string[]): Promise<CardRules> =>
  elevated(tx, async () => {
    const asked = await tx
      .select()
      .from(customerPrivacy)
      .where(inArray(customerPrivacy.phoneFingerprint, marks));
    const removed = await tx
      .select({ at: customerRemovals.removedAt })
      .from(customerRemovals)
      .where(
        and(
          eq(customerRemovals.merchantId, merchantId),
          inArray(customerRemovals.phoneFingerprint, marks),
        ),
      );
    return {
      hidesAddress: asked.some(({ hidesAddress }) => hidesAddress),
      scoreFrom: latest(asked.map(({ scoreFrom }) => scoreFrom)),
      removedAt: latest(removed.map(({ at }) => at)),
    };
  });

const latest = (moments: (Date | null)[]): Date | null =>
  moments.reduce((last, one) => (one && (!last || one > last) ? one : last), null);
