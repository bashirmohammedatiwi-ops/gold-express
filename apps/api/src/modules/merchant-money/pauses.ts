/** موظف طلب المال ثم خرج من عمله قبل أن يخرج المال: يتوقف طلبه حتى يؤكده صاحب الحساب */
import { type Allowance, memberCan } from "@dahab/shared";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { elevated, onlyRow, type Tx } from "../../db/client.ts";
import { merchantMembers, payouts } from "../../db/schema/index.ts";
import { NO_REQUEST, writeAudit } from "../../lib/audit.ts";
import { dueAt } from "../../lib/workplace.ts";
import { loadMember } from "../merchant-team/places.ts";
import { lockMerchantMoney } from "../payouts/dues.ts";
import { save } from "../payouts/payout-store.ts";

/** ليؤكد صاحب الحساب أو يلغي. بلا رد يُلغى الطلب ويعود المبلغ متاحاً */
const OWNER_TIME: Allowance = { clock: "days", days: 1 };

export const pauseRequestsOf = (tx: Tx, memberId: number): Promise<void> =>
  elevated(tx, async () => {
    const now = await loadMember(tx, memberId);
    if (now && memberCan(now, "money.use")) return;
    const { merchantId } = onlyRow(
      await tx
        .select({ merchantId: merchantMembers.merchantId })
        .from(merchantMembers)
        .where(eq(merchantMembers.id, memberId)),
    );
    // القفل قبل النظر: طلبه في اللحظة نفسها إما نراه هنا، أو يرى هو أنه أُوقف
    await lockMerchantMoney(tx, merchantId);
    const stillInBox = and(
      eq(payouts.askedByMember, memberId),
      inArray(payouts.status, ["requested", "reviewed", "approved"]),
      isNull(payouts.ownerBy),
      isNull(payouts.confirmedByMember),
    );
    const [row] = await tx.select().from(payouts).where(stillInBox);
    if (!row) return;
    await save(tx, row.id, { ownerBy: await dueAt(tx, row.branchId, OWNER_TIME) });
    await writeAudit(tx, NO_REQUEST, {
      actor: null,
      merchantId: row.merchantId,
      branchId: row.branchId,
      action: "payout.paused",
      entity: { id: row.id, label: row.merchantName },
      after: { amount: row.amount },
    });
  });
