/**
 * آلاف الخطوات العشوائية بالمال من أشخاص مختلفين، ثم يُسأل الدفتر بعد كل واحدة: هل كل دينار في مكان واحد؟
 * التشغيل العادي بذور ثابتة. وللتشغيل الطويل: MONEY_WALKS=300 عدد البذور، وMONEY_SEED=1000 أولها.
 */
import { afterAll, beforeAll, expect, test } from "vitest";
import { createMoneyWalk } from "./money-walk/index.ts";

const WALKS = Number(process.env.MONEY_WALKS ?? 6);
const FIRST_SEED = Number(process.env.MONEY_SEED ?? 1);
const DAYS = 4;
const STEPS_A_DAY = 70;

let world: Awaited<ReturnType<typeof createMoneyWalk>>;
beforeAll(async () => {
  world = await createMoneyWalk();
});
afterAll(() => world.close());

const seeds = Array.from({ length: WALKS }, (_, index) => FIRST_SEED + index);
test.each(seeds)("البذرة %i: كل دينار في مكان واحد", { timeout: 120_000 }, async (seed) => {
  const day = await world.start(seed);
  try {
    for (let i = 0; i < DAYS; i += 1) {
      await day.walk(STEPS_A_DAY);
      await day.nextDay();
    }
  } catch (error) {
    throw new Error(`${error}\n${day.story.join("\n")}`);
  }
  // بذرة رُفض أكثر ما فيها لا تختبر شيئاً
  expect(day.counts.accepted).toBeGreaterThan(day.counts.refused / 3);
});
