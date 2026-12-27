/** فتح دفعة جديدة بما هو جاهز للتاجر، من الفرع أو من تطبيقه */
import { nextWorkDay, type PayoutMethod, type Workplace } from "@dahab/shared";
import { and, eq } from "drizzle-orm";
import { elevated, onlyRow, type Tx } from "../../db/client.ts";
import { carriers, type merchants, payouts } from "../../db/schema/index.ts";
import { AppError } from "../../lib/errors.ts";
import { workplaceOf } from "../../lib/workplace.ts";
import { repayFromShipments } from "../advances/repay.ts";
import {
  lockMerchantMoney,
  PAYOUT_IS_OPEN,
  paidToPartner,
  pick,
  readyOf,
  reserve,
} from "./dues.ts";
import type { PayoutRow } from "./payout-rules.ts";

type MerchantRow = typeof merchants.$inferSelect;
interface Wanted {
  /** null كل الجاهز */
  amount: number | null;
  method: PayoutMethod;
}
type OpenedBy = Pick<
  typeof payouts.$inferInsert,
  "status" | "preparedBy" | "askedByMember" | "preparedByName" | "requestId"
>;

/** يوم عمل واحد: الساعة نفسها من يوم العمل التالي */
export function replyTime({ today, calendar }: Workplace): Date {
  const startOf = (day: string) => Date.parse(`${day}T00:00:00+03:00`);
  return new Date(startOf(nextWorkDay(today, calendar)) + Date.now() - startOf(today));
}

export async function openPayout(
  tx: Tx,
  merchant: MerchantRow,
  { amount, method }: Wanted,
  by: OpenedBy,
  { isSettlement = false } = {},
): Promise<PayoutRow> {
  await lockMerchantMoney(tx, merchant.id);
  if (merchant.payeeId !== null) throw paidToPartner();
  if (!isSettlement) await assertNotCarrier(tx, merchant.id);
  const place = await workplaceOf(tx, merchant.branchId);
  await assertNoneOpen(tx, merchant.id);
  await repayFromShipments(tx, merchant.id);
  const picked = pick(await readyOf(tx, merchant.id), amount);
  if (picked.total <= 0) throw nothingToPay(picked.smallest);
  // الحد لطلبات التجار الصغيرة. وصافي الشركة لا ينتظر، لأن مال تجارنا ينتظر تسويتها
  const minimum = isSettlement || !merchant.isActive ? 0 : place.rules.payoutMinimum;
  if (picked.total < minimum) {
    throw new AppError(409, "below_minimum", `أقل ما يُطلب ${minimum.toLocaleString("en")} د.ع`);
  }
  const row = await elevated(tx, async () =>
    onlyRow(
      await tx
        .insert(payouts)
        .values({
          ...by,
          merchantId: merchant.id,
          merchantName: merchant.name,
          branchId: merchant.branchId,
          method,
          amount: picked.total,
          lineCount: picked.ids.length,
          dueAt: replyTime(place),
        })
        .returning(),
    ),
  );
  await reserve(tx, row.id, picked.ids);
  return row;
}

/** مستحق شركة التوصيل يُخصم منه ما عليها أولاً، فلا يخرج إلا من تسويتها */
async function assertNotCarrier(tx: Tx, merchantId: number): Promise<void> {
  const isCarrier = eq(carriers.merchantId, merchantId);
  if ((await elevated(tx, () => tx.$count(carriers, isCarrier))) === 0) return;
  throw new AppError(409, "settle_net", "هذه شركة توصيل. حسابها يُسوّى بالصافي من ملفها");
}

async function assertNoneOpen(tx: Tx, merchantId: number): Promise<void> {
  const [open] = await elevated(tx, () =>
    tx
      .select({ id: payouts.id })
      .from(payouts)
      .where(and(eq(payouts.merchantId, merchantId), PAYOUT_IS_OPEN)),
  );
  if (open) throw new AppError(409, "payout_open", `للتاجر دفعة لم تنتهِ، رقمها ${open.id}`);
}

const nothingToPay = (smallest: number) =>
  smallest > 0
    ? new AppError(409, "amount_too_small", `أقل مبلغ ممكن ${smallest.toLocaleString("en")} د.ع`)
    : new AppError(409, "nothing_ready", "لا مال جاهز لهذا التاجر الآن");
