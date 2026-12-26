import { Readable } from "node:stream";
import { setTimeout as wait } from "node:timers/promises";
import Fastify from "fastify";
import { expect, test } from "vitest";
import type { App } from "../../../http/module.ts";
import { timeAnswers } from "./answer-time.ts";

test("انتظار بقية الطلب ليس من وقتنا، وعملنا منه", async () => {
  const app = Fastify();
  const times: Record<string, number> = {};
  timeAnswers(app as unknown as App, ({ url }, _status, ms) => {
    times[url] = ms;
  });
  app.post("/fast", async () => "ok");
  app.post("/ours", async () => {
    await wait(200);
    return "ok";
  });
  const send = (url: string) =>
    app.inject({
      ...{ method: "POST", url, headers: { "content-type": "application/json" } },
      payload: Readable.from(
        (async function* () {
          yield '{"a":';
          await wait(300);
          yield "1}";
        })(),
      ),
    });
  expect((await send("/fast")).statusCode).toBe(200);
  await send("/ours");
  expect(times["/fast"]).toBeLessThan(200);
  expect(times["/ours"]).toBeGreaterThanOrEqual(190);
  expect(times["/ours"]).toBeLessThan(400);
  await app.close();
});
