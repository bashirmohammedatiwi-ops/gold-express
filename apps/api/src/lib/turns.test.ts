import { expect, test } from "vitest";
import { inWorker, Turns } from "./turns.ts";

const script = (code: string) => new URL(`data:text/javascript,${encodeURIComponent(code)}`);
const FILLING = script("const all = []; while (true) all.push([]);");
const ENDLESS = script("while (true);");
const SMALL = script(`
  import { parentPort, workerData } from "node:worker_threads";
  parentPort.postMessage(Buffer.from(workerData));
`);

test("خيط ضمن حده يجيب", async () => {
  const answer = await inWorker(SMALL, "تم", { memoryMb: 100, ms: 5000 });
  expect(answer.toString()).toBe("تم");
});

test("خيط يملأ الذاكرة يتوقف قبل أن يأخذ ذاكرة السيرفر", async () => {
  await expect(inWorker(FILLING, null, { memoryMb: 100, ms: 20_000 })).rejects.toThrow("stopped");
  expect(process.memoryUsage().rss).toBeLessThan(1_500_000_000);
});

test("خيط لا ينتهي يتوقف بعد مدته", async () => {
  await expect(inWorker(ENDLESS, null, { memoryMb: 100, ms: 300 })).rejects.toThrow("stopped");
});

test("من يرسل أعمالاً كثيرة لا يأخذ أدوار غيره", async () => {
  const turns = new Turns(10, "حاول بعد دقيقة");
  const held = Promise.withResolvers<void>();
  const his = [1, 2, 3].map(() => turns.take(() => held.promise, 7));
  await expect(turns.take(async () => "رابع", 7)).rejects.toThrow("حاول");
  const other = turns.take(async () => "غيره", 8);
  held.resolve();
  await Promise.all(his);
  expect(await other).toBe("غيره");
  expect(await turns.take(async () => "بعدها", 7)).toBe("بعدها");
});
