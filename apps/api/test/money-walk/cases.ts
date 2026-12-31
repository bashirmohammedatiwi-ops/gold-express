/** القضايا، وما يُخصم على موظف بسببها */
import type { CaseDetail, ChargeDetail } from "@dahab/shared";
import { STEP } from "./dice.ts";
import { boxOf, NOTE, type Step, type Try } from "./parts.ts";

export const openCase: Step = async ({ couriers, everyone, one, roll, openBy, usually }) => {
  const found = await one<{ id: number; value: number }>(
    `select id, value::int as value from cases
     where (closed_at is null or kind = 'cash_shortage') and kind <> 'courier_absent'
     order by md5(id::text || $1::text) limit 1`,
    [roll.below(1_000_000)],
  );
  if (!found) return null;
  const opened = await openBy<CaseDetail>(everyone, `cases/${found.id}`, (one) => {
    const claims = one.compensations.reduce((sum, { steps }) => sum + steps.length, 0);
    return one.decisions.length + claims + (one.chargeable ? 1 : 0) + (one.lateCash ? 1 : 0);
  });
  if (!opened) return null;
  const { by, file } = opened;
  const box = by.branchId !== -1 ? boxOf(by.branchId, by.id) : "box of a region";
  const url = `cases/${found.id}`;
  const tries: Try[] = [];
  if (file.decisions.length > 0) {
    const decision = roll.pick(file.decisions);
    const partial = decision === "never_collected" || decision === "covers_debt";
    const { value } = found;
    tries.push({
      ...{ by, path: `${url}/decision` },
      body: {
        ...{ decision, note: NOTE, paper: "ق-1" },
        ...(partial && roll.chance(0.5) && { amount: Math.max(STEP, roll.money(value)) }),
      },
      moves: () => {
        if (decision === "cash_found") return [[box, value]];
        return decision === "cash_returned" ? [[box, -value]] : [];
      },
    });
  }
  if (file.chargeable) {
    const userId = file.chargeable.userId ?? roll.pick(couriers).id;
    tries.push({
      ...{ by, path: `${url}/charges` },
      body: { userId, ground: "gross_negligence", reason: "ترك الحقيبة مفتوحة" },
    });
  }
  if (file.lateCash) {
    const amount = Math.max(STEP, roll.money(file.lateCash));
    tries.push({
      ...{ by, path: `${url}/late-cash` },
      body: { amount, remaining: file.lateCash, note: NOTE },
      moves: () => [[box, amount]],
    });
  }
  if (file.canPropose)
    tries.push({
      ...{ by, path: `${url}/compensations` },
      body: {
        ...{ reason: roll.pick(["lost", "partial", "fee"]), basis: "agreed", isMass: false },
        ...{ amount: STEP + roll.money(60_000), note: NOTE },
      },
    });
  for (const { id, steps } of file.compensations)
    if (steps.length > 0) {
      const step = usually(steps, ["reject"]);
      tries.push({
        ...{ by, path: `compensations/${id}/steps` },
        body: {
          step,
          note: NOTE,
          ...(step === "revise" && { amount: STEP + roll.money(60_000) }),
        },
      });
    }
  return tries.length > 0 ? roll.pick(tries) : null;
};

export const stepCharge: Step = async ({ everyone, one, roll, openBy, usually }) => {
  const open = await one<{ id: number; user: string }>(
    `select id, user_id as "user" from charges where stage not in ('settled', 'dropped')
     order by md5(id::text || $1::text) limit 1`,
    [roll.below(1_000_000)],
  );
  if (!open) return null;
  const found = await openBy<ChargeDetail>(
    everyone,
    `charges/${open.id}`,
    (one) => one.steps.length,
  );
  if (!found) return null;
  const { by, file } = found;
  const { steps, value, remaining } = file;
  if (steps.length === 0) return null;
  const step = usually(steps, ["drop"]);
  const plan = { amount: roll.count(value), monthlyWage: 500_000, instalment: 100_000 };
  const amount = Math.max(STEP, roll.money(Math.abs(remaining)));
  const box = boxOf(by.branchId, by.id);
  return {
    ...{ by, path: `charges/${open.id}/steps` },
    body: {
      ...{ step, note: NOTE, paper: "ق-2" },
      ...(["decide", "review", "rule"].includes(step) && plan),
      ...(["pay", "deduct"].includes(step) && { amount, remaining }),
    },
    moves: () => {
      if (step === "pay") return [[box, amount]];
      return step === "refund" ? [[box, remaining]] : [];
    },
  };
};
