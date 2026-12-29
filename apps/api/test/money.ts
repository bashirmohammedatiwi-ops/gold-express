/** ما تحتاجه اختبارات المال: دفتر نظيف، ونقد في صندوق، وأرصدة تُقرأ كما يقرؤها الناس */
import {
  type AccountKind,
  balanceOf,
  type CashClosing,
  type CourierAppDay,
  notesOf,
} from "@dahab/shared";
import { expect } from "vitest";
import type { BranchWork } from "./branch-work.ts";
import type { Person, World } from "./world.ts";

/** يمسح مال الاختبار السابق كله. الجداول التي لا تُمسح يُرفع قفلها هنا فقط */
export async function resetMoney({ owner }: Pick<World, "owner">): Promise<void> {
  const locked = [
    ["advance_events", "advance_events_no_change"],
    ["company_limits", "company_limits_no_change"],
    ["cash_counts", "cash_counts_no_change"],
    ["branch_closings", "branch_closings_no_change"],
    ["charge_events", "charge_events_no_change"],
    ["case_events", "case_events_no_change"],
    ["compensation_steps", "compensation_steps_no_change"],
    ["goods_events", "goods_events_no_change"],
    ["ticket_events", "ticket_events_no_change"],
    ["ledger_entries", "ledger_entries_no_change"],
    ["ledger_lines", "ledger_lines_no_change"],
  ];
  const each = (action: "enable" | "disable") =>
    owner.query(
      locked.map(([table, name]) => `alter table ${table} ${action} trigger ${name}`).join(";"),
    );
  await each("disable");
  await owner.query(`delete from opening_objections; delete from opening_moves;
    delete from advance_events; delete from advances; delete from advance_terms;
    delete from charge_events; delete from charges;
    delete from goods_photos; delete from goods_events; delete from goods_decisions;
    delete from company_goods; delete from compensation_steps; delete from compensations;
    delete from ticket_events; delete from photo_links; delete from tickets; delete from case_events; delete from cases; delete from cash_counts; delete from merchant_dues;
    delete from payouts; delete from early_pays; delete from company_limits;
    delete from merchant_debts; delete from cash_closings; delete from cash_transfer_witnesses;
    delete from cash_transfers; delete from box_checks; delete from box_flags;
    delete from expenses; delete from branch_closings;
    delete from courier_days; delete from courier_setups; delete from work_rules;
    delete from ledger_lines; delete from ledger_entries; delete from account_checkpoints; delete from ledger_checks;
    delete from ledger_days; delete from ledger_months; delete from profit_days; delete from profit_lines;
    update accounts set balance = 0;
    update shipments set status = 'cancelled', holder_user_id = null`);
  await each("enable");
}

/** كأن الإدارة لم تحدد حد الشركة بعد */
export const forgetLimits = ({ owner }: Pick<World, "owner">) =>
  owner.query(`alter table company_limits disable trigger company_limits_no_change;
    delete from company_limits;
    alter table company_limits enable trigger company_limits_no_change`);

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

/** سلّم المندوب شحنة بخمسين ألفاً، ثم عُدّ نقده ناقصاً هذا القدر وأُقفل. يعيد رقم الإقفال */
export async function deliverAndCount(
  w: BranchWork,
  courier: Person,
  short: number,
): Promise<number> {
  await deliverBy(w, courier, w.cookies.courier, await w.stored(), 50_000);
  return countCash(w, courier, w.cookies.courier, short);
}

export async function deliverBy(
  w: BranchWork,
  courier: Person,
  cookie: string,
  number: string,
  collected: number,
): Promise<void> {
  await w.goOut(courier, number);
  await w.accept(courier);
  await w.mustAct(cookie, number, "deliver", { collected });
}

/** يُغلق يومه ويُعد نقده ناقصاً هذا القدر، ويوافق. يعيد رقم الإقفال */
export async function countCash(
  w: BranchWork,
  courier: Person,
  cookie: string,
  short = 0,
): Promise<number> {
  const { cash, commission } = await w.must<CourierAppDay>(cookie, "GET", "/api/courier-app/day");
  expect((await w.closeDay(courier)).statusCode).toBe(200);
  const { id, closedAt } = await w.must<CashClosing>(
    w.cookies.witness,
    "POST",
    `/api/couriers/${courier.id}/cash-counts`,
    { notes: notesOf(cash - commission - short) },
  );
  if (!closedAt) {
    await w.must(cookie, "POST", `/api/cash-closings/${id}/answer`, {
      answer: "agreed",
    });
  }
  return id;
}
