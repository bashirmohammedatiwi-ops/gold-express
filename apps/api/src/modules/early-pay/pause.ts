/** إيقاف «عند التسليم» فوراً حين يظهر سبب، ثم تقرر الإدارة */
import { EARLY_PAY_PAUSES, type EarlyPayPause } from "@dahab/shared";
import { and, count, eq, gte, isNull } from "drizzle-orm";
import { elevated, onlyRow, type Tx } from "../../db/client.ts";
import { earlyPays, merchantDues, merchants } from "../../db/schema/index.ts";
import { writeAudit } from "../../lib/audit.ts";
import { workplaceOf } from "../../lib/workplace.ts";
import { dropEarly, IS_RUNNING } from "../payouts/early-dues.ts";

const NO_REQUEST = { ip: "", userAgent: null };
/** المدة التي تُحسب فيها الإلغاءات */
const CANCELS_DAYS = 30;

export const runningOf = (tx: Tx, merchantId: number) =>
  elevated(tx, async () => {
    const [row] = await tx
      .select()
      .from(earlyPays)
      .where(and(eq(earlyPays.merchantId, merchantId), IS_RUNNING));
    return row;
  });

/** مال التاجر مقفل قبلها. لا تفعل شيئاً إذا لم يكن «عند التسليم» يعمل */
export async function pauseEarlyPay(
  tx: Tx,
  merchantId: number,
  reason: EarlyPayPause,
): Promise<void> {
  const [paused] = await elevated(tx, () =>
    tx
      .update(earlyPays)
      .set({ pausedAt: new Date(), pauseReason: reason })
      .where(and(eq(earlyPays.merchantId, merchantId), IS_RUNNING))
      .returning(),
  );
  if (!paused) return;
  await dropEarly(tx, merchantId);
  const merchant = onlyRow(
    await elevated(tx, () =>
      tx
        .select({ name: merchants.name, branchId: merchants.branchId })
        .from(merchants)
        .where(eq(merchants.id, merchantId)),
    ),
  );
  // باسم النظام، ولو ظهر السبب في خطوة نفذها موظف
  await elevated(tx, () =>
    writeAudit(tx, NO_REQUEST, {
      actor: null,
      action: "early_pay.paused",
      entity: { id: paused.id, label: merchant.name },
      branchId: merchant.branchId,
      after: { reason: EARLY_PAY_PAUSES[reason] },
    }),
  );
}

/** يُستدعى بعد إلغاء تسليم دُفع. ما صُحح لأنه خطؤنا لا يُحسب */
export async function pauseAfterCancels(tx: Tx, merchantId: number): Promise<void> {
  const running = await runningOf(tx, merchantId);
  if (!running) return;
  const monthAgo = new Date(Date.now() - CANCELS_DAYS * 86_400_000);
  const since = running.resumedAt && running.resumedAt > monthAgo ? running.resumedAt : monthAgo;
  const { cancels, branchId } = await elevated(tx, async () => ({
    ...onlyRow(
      await tx
        .select({ cancels: count() })
        .from(merchantDues)
        .where(
          and(
            eq(merchantDues.merchantId, merchantId),
            eq(merchantDues.kind, "delivery_cancelled"),
            isNull(merchantDues.voidAt),
            gte(merchantDues.at, since),
          ),
        ),
    ),
    ...onlyRow(
      await tx
        .select({ branchId: merchants.branchId })
        .from(merchants)
        .where(eq(merchants.id, merchantId)),
    ),
  }));
  const { rules } = await workplaceOf(tx, branchId);
  if (cancels >= rules.earlyPayCancels) await pauseEarlyPay(tx, merchantId, "cancellations");
}
