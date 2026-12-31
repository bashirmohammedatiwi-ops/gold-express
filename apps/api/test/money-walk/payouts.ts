/** ما يخرج من الصندوق: المصروف، ودفعات التجار */
import type { PayoutDetail } from "@dahab/shared";
import { STEP } from "./dice.ts";
import { boxOf, type Moves, NOTE, roadOf, type Step } from "./parts.ts";

export const spend: Step = async ({ cashiers, managers, treasurers, moneyPeople, all, roll }) => {
  const open = await all<{ id: number; amount: number }>(
    "select id, amount::int as amount from expenses where status in ('requested', 'approved') order by id",
  );
  if (open.length === 0 || roll.chance(0.3)) {
    const by = roll.pick([...cashiers, ...managers, ...treasurers]);
    return {
      ...{ by, path: "expenses" },
      body: {
        ...{ branchId: by.branchId, category: "fuel", amount: STEP + roll.money(80_000) },
        ...{ description: "وقود سيارة الفرع", receipt: null },
      },
    };
  }
  const { id, amount } = roll.pick(open);
  const by = roll.pick(moneyPeople);
  const name = roll.pick([
    "approve",
    "approve",
    "approve",
    "pay",
    "pay",
    "pay",
    "reject",
    "cancel",
  ]);
  return {
    ...{ by, path: `expenses/${id}/${name}`, body: { note: NOTE } },
    moves: () => (name === "pay" ? [[boxOf(by.branchId, by.id), -amount]] : []),
  };
};

export const newPayout: Step = async ({ cashiers, shops, all, early, roll }) => {
  const ready = await all<{ id: number }>(
    `select coalesce(m.payee_id, m.id) as id from merchant_dues d join merchants m on m.id = d.merchant_id
     where d.paid_at is null and d.void_at is null and d.payout_id is null
       and d.held_by_case_id is null and (d.cash_at is not null or d.merchant_id = ${early.id})
     group by 1 having sum(d.amount) > 0 order by 1`,
  );
  const merchantId = roll.pick(ready.length > 0 ? ready : shops).id;
  return {
    ...{ by: roll.pick(cashiers), path: "payouts" },
    body: {
      merchantId,
      amount: roll.chance(0.7) ? null : roll.money(150_000) + STEP,
      method: roll.pick(["at_branch", "sent"]),
    },
  };
};

export const stepPayout: Step = async (walk) => {
  const { w, couriers, moneyPeople, one, roll, openBy } = walk;
  const open = await one<{
    id: number;
    amount: number;
    carrier: string | null;
    status: string;
  }>(
    `select id, amount::int as amount, carrier_id as carrier, status from payouts
     where status in ('requested', 'reviewed', 'approved', 'out') order by md5(id::text || $1::text) limit 1`,
    [roll.below(1_000_000)],
  );
  if (!open) return newPayout(walk);
  const found = await openBy<PayoutDetail>(
    moneyPeople,
    `payouts/${open.id}`,
    ({ actions }) => actions.filter((name) => name !== "cancel" && name !== "reject").length,
  );
  if (!found) return null;
  const { by, file } = found;
  const { actions } = file;
  const isForbidden = actions.length === 0 || roll.chance(0.08);
  const all = [
    "review",
    "approve",
    "reject",
    "hand_over",
    "send",
    "confirm",
    "bring_back",
    "cancel",
  ];
  const others = all.filter((name) => !(actions as string[]).includes(name));
  // الإلغاء والرفض أقل من غيرهما، فلا تنتهي كل دفعة قبل أن تخرج
  const usual = actions.filter((name) => name !== "cancel" && name !== "reject");
  const name = isForbidden
    ? roll.pick(others)
    : roll.pick(usual.length > 0 && roll.chance(0.85) ? usual : actions);
  const carrier = roll.pick(couriers);
  const bodies: Record<string, object> = {
    reject: { refusal: "wrong_lines", note: NOTE },
    hand_over: { receiverName: "علي حسن" },
    confirm: { receiverName: "علي حسن" },
    send: { carrierId: carrier.id },
    bring_back: { note: NOTE },
    cancel: { note: NOTE },
  };
  const box = boxOf(w.basra.id, by.id);
  const { amount } = open;
  const moves: Record<string, Moves> = {
    hand_over: [[box, -amount]],
    send: [
      [box, -amount],
      [roadOf(carrier.id), amount],
    ],
    confirm: [[roadOf(open.carrier), -amount]],
    bring_back: [
      [box, amount],
      [roadOf(open.carrier), -amount],
    ],
  };
  return {
    ...{ by, isForbidden, path: `payouts/${open.id}/${name.replace("_", "-")}` },
    ...{ body: bodies[name] ?? {}, moves: () => moves[name] ?? [] },
  };
};
