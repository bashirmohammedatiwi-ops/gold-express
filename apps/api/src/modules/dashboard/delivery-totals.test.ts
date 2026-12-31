import { randomUUID } from "node:crypto";
import type { CourierResultAnswer } from "@dahab/shared";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import { countCash, resetMoney } from "../../../test/money.ts";
import { observeQueries } from "../../../test/queries.ts";

let w: BranchWork;
beforeAll(async () => {
  w = await createBranchWork();
});
beforeEach(async () => {
  await resetMoney(w);
  await w.owner.query("delete from branch_days");
});
afterAll(() => w.close());

const totals = async () =>
  (
    await w.owner.query(
      `select delivered_of_out, delivered, collected::int, fees::int from branch_days
   where branch_id=$1 order by day`,
      [w.basra.id],
    )
  ).rows;
const empty = { delivered_of_out: 0, delivered: 0, collected: 0, fees: 0 };
const delivered = { ...empty, delivered: 1, collected: 50_000, fees: 5_000 };
const updates = (statements: string[]) => statements.filter((q) => q.includes("bump_branch_day("));

async function send(number: string) {
  const at = new Date().toISOString();
  const result = {
    number,
    requestId: randomUUID(),
    at,
    knownAt: at,
    result: "deliver",
    collected: 50_000,
  };
  return w.must<CourierResultAnswer[]>(w.cookies.courier, "POST", "/api/courier-app/results", {
    sentAt: at,
    results: [result],
  });
}

test.each([
  { yesterday: false, closed: false },
  { yesterday: true, closed: false },
  { yesterday: false, closed: true },
  { yesterday: true, closed: true },
])(
  "نتيجة المندوب مرة لكل يوم مع عكسها، الخروج أمس $yesterday وإقفال النقد $closed",
  async ({ yesterday, closed }) => {
    const number = await w.stored();
    await w.goOut(w.people.courier, number);
    await w.accept(w.people.courier);
    if (yesterday) {
      await w.owner.query(
        "update shipments set listed_at=listed_at-interval '1 day', went_out_at=went_out_at-interval '1 day' where number=$1",
        [number],
      );
      await w.owner.query("update branch_days set day=day-1");
    }
    const { value, statements } = await observeQueries(() => send(number));
    expect(value).toMatchObject([{ outcome: "saved" }]);
    expect(updates(statements)).toHaveLength(yesterday ? 2 : 1);
    expect(statements.filter((q) => /from "holidays"/i.test(q))).toEqual([]);
    expect(await totals()).toEqual(
      yesterday
        ? [{ ...empty, delivered_of_out: 1 }, delivered]
        : [{ ...delivered, delivered_of_out: 1 }],
    );
    if (closed) await countCash(w, w.people.courier, w.cookies.courier);
    const undo = await observeQueries(() =>
      w.mustAct(w.cookies.manager, number, closed ? "cancel_delivery" : "correct_delivery", {
        note: "الزبون لم يستلم",
      }),
    );
    expect(updates(undo.statements)).toHaveLength(yesterday ? 2 : 1);
    expect(await totals()).toEqual(yesterday ? [empty, empty] : [empty]);
  },
);
