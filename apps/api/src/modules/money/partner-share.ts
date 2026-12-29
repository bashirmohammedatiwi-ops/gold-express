/**
 * نصيب الشريك من أجرة شحنة سُلّمت لتاجره. يُكتب في قيد التسليم نفسه وسطراً في حساب الشريك،
 * ويُسحب معه إذا أُلغي. وتجعله القاعدة جاهزاً مع نقدها (commission_follows_cash)
 */
import { type Line, partnerCommission, partnerLines, reversed } from "@dahab/shared";
import { and, desc, eq, isNull, or, sql } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { merchantDues, partnerCommissions, partnerLinks, partners } from "../../db/schema/index.ts";
import type { ShipmentHappening } from "../../lib/events.ts";
import { hasLeftBox, recountOpenPayout } from "../payouts/dues.ts";
import type { ShipmentRow } from "../shipments/shipment-row.ts";
import { addDue, voidDue } from "./shipment-money.ts";

export interface Share {
  partnerId: number;
  amount: number;
}

/**
 * باتفاق يوم إنشائها، كأجرتها، فلا يغيّرها ما اتُّفق عليه بعده. ولتاجر عند شريكين نصيب واحد:
 * لمن أنشأها نظامه، ثم للأقدم
 */
export async function shareOf(tx: Tx, row: ShipmentRow): Promise<Share | null> {
  const at = sql`${row.createdAt.toISOString()}::timestamptz`;
  const [found] = await elevated(tx, () =>
    tx
      .select({
        partnerId: partnerLinks.partnerId,
        way: partnerCommissions.way,
        value: partnerCommissions.value,
      })
      .from(partnerLinks)
      .innerJoin(
        partners,
        and(
          eq(partners.merchantId, partnerLinks.partnerId),
          or(isNull(partners.stoppedAt), sql`${partners.stoppedAt} > ${at}`),
        ),
      )
      .innerJoin(
        partnerCommissions,
        and(
          eq(partnerCommissions.partnerId, partnerLinks.partnerId),
          eq(partnerCommissions.status, "agreed"),
          sql`${partnerCommissions.startsAt} <= ${at}`,
          or(isNull(partnerCommissions.endsAt), sql`${partnerCommissions.endsAt} > ${at}`),
        ),
      )
      .where(
        and(
          eq(partnerLinks.merchantId, row.merchantId),
          sql`${partnerLinks.activeFrom} <= ${at}`,
          or(eq(partnerLinks.status, "active"), sql`${partnerLinks.decidedAt} > ${at}`),
        ),
      )
      .orderBy(
        sql`(${partnerLinks.keyId} is not distinct from ${row.createdByMember}::int) desc`,
        partnerLinks.id,
      )
      .limit(1),
  );
  if (!found) return null;
  const amount = partnerCommission(found.way, found.value, row.fee ?? 0);
  return amount > 0 ? { partnerId: found.partnerId, amount } : null;
}

export const shareLines = (share: Share | null, { currentBranchId }: ShipmentRow): Line[] =>
  share ? partnerLines(share.partnerId, currentBranchId, share.amount) : [];

/** cashAt كما لشحنته: بلا نقد لا شيء ينتظر وصوله */
export async function addShare(
  tx: Tx,
  { after, at }: ShipmentHappening,
  share: Share | null,
  cashAt: Date | null,
): Promise<void> {
  if (!share) return;
  const owned = { ...after, merchantId: share.partnerId };
  await addDue(tx, owned, "partner_commission", { at, amount: share.amount, cashAt });
}

/** آخر ما كُتب له عنها. السالب سحب ما قبله، فلا شيء له الآن */
const shareDueOf = (tx: Tx, shipmentId: number) =>
  elevated(tx, async () => {
    const [due] = await tx
      .select()
      .from(merchantDues)
      .where(
        and(
          eq(merchantDues.shipmentId, shipmentId),
          eq(merchantDues.kind, "partner_commission"),
          isNull(merchantDues.voidAt),
        ),
      )
      .orderBy(desc(merchantDues.id))
      .limit(1);
    return due && due.amount > 0 ? due : undefined;
  });

/** من يمس تصحيح تسليمها ماله: تاجرها وشريكه. مرتبين، فلا ينتظر تصحيحان أحدهما الآخر */
export async function ownersOf(tx: Tx, { id, merchantId }: ShipmentRow): Promise<number[]> {
  const share = await shareDueOf(tx, id);
  return share ? [merchantId, share.merchantId].sort((a, b) => a - b) : [merchantId];
}

/** ما لم يخرج من الصندوق يُلغى، وما استلمه الشريك يُخصم من حسابه. يرجع عكس ما كُتب في الدفتر */
export async function takeBackShare(
  tx: Tx,
  { after, at }: ShipmentHappening,
): Promise<readonly Line[]> {
  const share = await shareDueOf(tx, after.id);
  if (!share) return [];
  const { merchantId, branchId, amount } = share;
  if (await hasLeftBox(tx, share)) {
    const owned = { ...after, merchantId, currentBranchId: branchId };
    await addDue(tx, owned, "partner_commission", { at, amount: -amount, cashAt: at });
  } else {
    await voidDue(tx, share.id, { voidAt: at, payoutId: null });
  }
  await recountOpenPayout(tx, merchantId);
  return reversed(partnerLines(merchantId, branchId, amount));
}
