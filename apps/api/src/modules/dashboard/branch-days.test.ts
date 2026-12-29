/** أرقام اليوم: المسلّم من خروج اليوم لا يزيد على ما خرج فيه */
import { type BranchBoard, todayProgress } from "@dahab/shared";
import { afterAll, beforeAll, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";

let w: BranchWork;
beforeAll(async () => {
  w = await createBranchWork();
});
afterAll(() => w.close());

const today = async () => {
  const { items } = await w.must<BranchBoard>(w.cookies.admin, "GET", "/api/overview/branches");
  const row = items.find(({ id }) => id === w.basra.id);
  if (!row) throw new Error("branch not listed");
  return row;
};
const handOver = (...numbers: string[]) =>
  w.scanAll(w.cookies.store, "hand_over", numbers, { courierId: w.people.courier2.id });

test("خرجت أمس وأخذها اليوم مندوب آخر فسلّمها: خروج اليوم يشملها، فلا تزيد النسبة على 100%", async () => {
  const { courier, courier2 } = w.people;
  const [late, sent] = [await w.stored(), await w.stored()];
  await w.goOut(courier, late);
  await w.accept(courier);
  await w.passDays(1);
  await w.owner.query("update branch_days set day = day - 1");
  await handOver(late);
  await w.goOut(courier2, sent);
  await w.accept(courier2);
  await w.mustAct(w.cookies.courier2, late, "deliver");
  await w.mustAct(w.cookies.courier2, sent, "deliver");
  const day = await today();
  expect(day).toMatchObject({ outForDelivery: 2, deliveredOfOut: 2, delivered: 2 });
  expect(todayProgress(day)).toBe(1);
});

test("انتقالها بين مندوبين في يومها ليس خروجاً ثانياً", async () => {
  const before = await today();
  const number = await w.stored();
  const third = await w.addPerson("courier", "branch", { branchId: w.basra.id });
  await w.goOut(third, number);
  await handOver(number);
  expect((await today()).outForDelivery - before.outForDelivery).toBe(1);
});
