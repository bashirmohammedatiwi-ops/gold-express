import { expect, test } from "vitest";
import { BATCH, drain, inTurn } from "./in-turn.ts";

test("ما فشل لا يوقف ما بعده، ويُرفع في النهاية", async () => {
  const done: number[] = [];
  const work = inTurn([1, 2, 3], async (one) => {
    if (one === 2) throw new Error("second");
    done.push(one);
  });
  await expect(work).rejects.toMatchObject({ errors: [new Error("second")] });
  expect(done).toEqual([1, 3]);
});

test("تستمر الدورة حتى تفرغ، ولو فشلت دفعة كاملة", async () => {
  const all = Array.from({ length: BATCH * 2 + 1 }, (_, index) => ({ id: index + 1 }));
  const seen: number[] = [];
  const work = drain(
    async (after) => all.filter(({ id }) => id > after).slice(0, BATCH),
    async ({ id }) => {
      seen.push(id);
      if (id <= BATCH) throw new Error(`row ${id}`);
    },
  );
  await expect(work).rejects.toMatchObject({ errors: { length: BATCH } });
  expect(seen).toHaveLength(all.length);
});
