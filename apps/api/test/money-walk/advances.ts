/** سلفة تاجر: تُطلب، وتُدفع، وتُسدد */
import type { AdvanceDetail } from "@dahab/shared";
import { STEP } from "./dice.ts";
import { boxOf, NOTE, type Step } from "./parts.ts";

export const advance: Step = async ({
  w,
  cashiers,
  managers,
  moneyPeople,
  one,
  borrower,
  roll,
  openBy,
  usually,
}) => {
  const open = await one<{ id: number }>(
    "select id from advances where status in ('requested', 'approved', 'open') limit 1",
  );
  if (!open)
    return {
      ...{
        by: roll.pick([...managers, ...cashiers]),
        path: `merchants/${borrower.id}/advance`,
      },
      body: { amount: 10_000 + roll.money(90_000), note: NOTE },
    };
  const found = await openBy<AdvanceDetail>(
    moneyPeople,
    `advances/${open.id}`,
    ({ actions }) => actions.filter((name) => name !== "reject").length,
  );
  if (!found) return null;
  const { by, file } = found;
  if (file.actions.length === 0) return null;
  const step = usually(file.actions, ["reject", "write_off"]);
  const { remaining } = file;
  const amount = step.startsWith("repay")
    ? Math.max(STEP, roll.money(remaining))
    : step === "approve"
      ? 1000 + roll.money(9000)
      : (file.payable ?? file.amount);
  const box = boxOf(w.basra.id, by.id);
  return {
    ...{ by, path: `advances/${open.id}/steps` },
    body: {
      ...{ step, amount, remaining, note: NOTE, paper: "س-1", receiverName: "علي حسن" },
    },
    moves: () => {
      if (step === "pay") return [[box, -amount]];
      return step === "repay" ? [[box, amount]] : [];
    },
  };
};
