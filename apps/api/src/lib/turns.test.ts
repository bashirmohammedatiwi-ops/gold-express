import { expect, test } from "vitest";
import { inWorker } from "./turns.ts";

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
