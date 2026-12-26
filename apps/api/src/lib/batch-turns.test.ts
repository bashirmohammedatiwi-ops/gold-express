import { expect, test } from "vitest";
import { BatchTurns } from "./batch-turns.ts";

/** دفعات تنتهي عندما نقول، وترتيب ما بدأ منها */
function setUp() {
  const turns = new BatchTurns();
  const started: string[] = [];
  const finish = new Map<string, () => void>();
  const send = (merchantId: number, name: string) =>
    turns.run(merchantId, () => {
      started.push(name);
      return new Promise<void>((resolve) => finish.set(name, resolve));
    });
  const end = async (name: string) => {
    finish.get(name)?.();
    await new Promise(setImmediate);
  };
  return { started, send, end };
}

test("واحدة لكل تاجر، واثنتان في السيرفر، ولا يسبق تاجر غيره بكثرة دفعاته", async () => {
  const { started, send, end } = setUp();
  for (const name of ["a1", "a2", "a3"]) void send(1, name);
  void send(2, "b1");
  void send(3, "c1");
  await new Promise(setImmediate);
  expect(started).toEqual(["a1", "b1"]);
  await end("b1");
  expect(started).toEqual(["a1", "b1", "c1"]);
  await end("a1");
  expect(started.at(-1)).toBe("a2");
});

test("ما زاد على المنتظر يُرد، وفشل دفعة يفتح مكانها", async () => {
  const turns = new BatchTurns();
  let fail: (error: Error) => void = () => {};
  const first = turns.run(1, () => new Promise((_, reject) => (fail = reject)));
  await new Promise(setImmediate);
  const others = Array.from({ length: 5 }, () => turns.run(1, async () => "done"));
  await expect(turns.run(1, async () => "late")).rejects.toMatchObject({ status: 429 });
  fail(new Error("lost"));
  await expect(first).rejects.toThrow("lost");
  expect(await Promise.all(others)).toEqual(Array(5).fill("done"));
});
