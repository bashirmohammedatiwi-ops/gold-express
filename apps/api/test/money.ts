/** ما تحتاجه اختبارات المال: دفتر نظيف، ونقد في صندوق، وأرصدة تُقرأ كما يقرؤها الناس */
import { type AccountKind, balanceOf, NOTES, type NoteCounts } from "@dahab/shared";
import { expect } from "vitest";
import type { World } from "./world.ts";

/** يمسح مال الاختبار السابق كله. الجداول التي لا تُمسح يُرفع قفلها هنا فقط */
export async function resetMoney({ owner }: Pick<World, "owner">): Promise<void> {
  const locked = [
    ["cash_counts", "cash_counts_no_change"],
    ["branch_closings", "branch_closings_no_change"],
  ];
  const each = (action: "enable" | "disable") =>
    owner.query(
      locked.map(([table, name]) => `alter table ${table} ${action} trigger ${name}`).join(";"),
    );
  await each("disable");
  await owner.query(`delete from cases; delete from cash_counts; delete from merchant_dues;
    delete from payouts; delete from early_pays; delete from early_pay_limits;
    delete from merchant_debts; delete from cash_closings; delete from cash_transfer_witnesses;
    delete from cash_transfers; delete from box_checks; delete from box_flags;
    delete from expenses; delete from branch_closings;
    delete from courier_days; delete from courier_setups; delete from work_rules;
    update accounts set balance = 0;
    update shipments set status = 'cancelled', holder_user_id = null`);
  await each("enable");
}

/** يضع في الصندوق نقداً من مصرف الشركة، بلا إعادة رحلته */
export const putInBox = (
  { owner }: Pick<World, "owner">,
  userId: string,
  branchId: number | null,
  amount: number,
) =>
  owner.query(
    `select post_entry('transfer_received', now(), $1, null, null, null, 'اختبار', null, $2::jsonb)`,
    [
      branchId,
      JSON.stringify([
        { kind: "cash_box", branch_id: branchId, user_id: userId, amount },
        { kind: "bank", amount: -amount },
      ]),
    ],
  );

/** مجموع أرصدة كل نوع، بلا الأصفار. ومجموع الدفتر كله صفر دائماً */
export async function balances({
  owner,
}: Pick<World, "owner">): Promise<Partial<Record<AccountKind, number>>> {
  const { rows } = await owner.query<{ kind: AccountKind; sum: string }>(
    "select kind, sum(balance) from accounts group by kind having sum(balance) <> 0",
  );
  const sums = rows.map(({ kind, sum }) => [kind, Number(sum)] as const);
  expect(sums.reduce((total, [, sum]) => total + sum, 0)).toBe(0);
  return Object.fromEntries(sums.map(([kind, sum]) => [kind, balanceOf(kind, sum)]));
}

/** المبلغ بأقل عدد من الأوراق */
export function notesOf(amount: number): NoteCounts {
  const counts: NoteCounts = {};
  let left = amount;
  for (const note of NOTES) {
    const count = Math.floor(left / note);
    if (count > 0) counts[`${note}`] = count;
    left -= count * note;
  }
  if (left !== 0) throw new Error(`${amount} cannot be counted in notes`);
  return counts;
}
